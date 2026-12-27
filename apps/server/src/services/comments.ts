import { and, eq, getTableColumns, ne, sql } from "drizzle-orm"
import { comments } from "@driftlog/db"
import type { CommentStatus } from "@driftlog/schema"
import { enqueue, enqueueCommentNotification } from "../jobs/queue"
import { moderate } from "../lib/ai"
import { db } from "../lib/db"

// xmin 标识本次写入，让旧任务失效，也让撤回后重新批准能再次通知。
const version = sql<string>`xmin::text`
const fields = { ...getTableColumns(comments), version }

export async function createComment(input: typeof comments.$inferInsert) {
  const [row] = await db.insert(comments).values(input).returning(fields)
  const { version, ...comment } = row!
  if (comment.status === "approved") await enqueueCommentNotification(comment.id, version)
  else await enqueue("comment.created", { id: comment.id, action: "moderate", version })
  return comment
}

export async function setCommentStatus(id: number, status: CommentStatus, pendingVersion?: string) {
  const condition = pendingVersion
    ? and(eq(comments.status, "pending"), eq(version, pendingVersion))
    : ne(comments.status, status)
  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(comments)
      .set({ status })
      .where(and(eq(comments.id, id), condition))
      .returning(fields)
    if (!row) {
      if (pendingVersion) return
      const [current] = await tx.select().from(comments).where(eq(comments.id, id))
      return current
    }
    const { version: updatedVersion, ...comment } = row
    // 入队失败时回滚审核结果，重试仍能触发批准。
    if (status === "approved") await enqueueCommentNotification(id, updatedVersion)
    return comment
  })
}

export async function moderateComment(id: number, pendingVersion?: string) {
  const [c] = await db.select(fields).from(comments).where(eq(comments.id, id))
  if (!c) return
  // 旧任务只有 ID，可能是站长评论、人工批准或已完成审核的重试。
  if (!pendingVersion && c.status === "approved") {
    await enqueueCommentNotification(id, c.version)
    return
  }
  if (c.status !== "pending" || (pendingVersion && c.version !== pendingVersion)) return
  const result = await moderate(c.body, c.author)
  await setCommentStatus(id, result?.verdict ?? "approved", c.version)
}

export async function getApprovedComment(id: number, approvedVersion: string) {
  // 通知可能先于审核事务提交，先按 ID 等行锁释放，再判断批准版本。
  const [c] = await db.select(fields).from(comments).where(eq(comments.id, id)).for("share")
  if (c?.status === "approved" && c.version === approvedVersion) return c
}
