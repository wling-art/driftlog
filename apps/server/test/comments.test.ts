import { afterEach, beforeEach, expect, spyOn, test } from "bun:test"
import { Job, Queue } from "bullmq"
import { eq } from "drizzle-orm"
import { z } from "zod"
import { comments, entries, user } from "@driftlog/db"
import { commentStatus, type CommentStatus } from "@driftlog/schema"
import { app } from "../src/app"
import { auth } from "../src/auth"
import { runJob } from "../src/jobs/handlers"
import { queue, type Jobs, type Name } from "../src/jobs/queue"
import * as ai from "../src/lib/ai"
import { db } from "../src/lib/db"
import * as mail from "../src/lib/mail"
import * as realtime from "../src/lib/realtime"
import * as umami from "../src/lib/umami"

async function request(path: string, body: object) {
  const res = await app.handle(
    new Request(`http://localhost${path}`, {
      method: path === "/comments" ? "POST" : "PATCH",
      headers: { "content-type": "application/json", "cf-connecting-ip": crypto.randomUUID() },
      body: JSON.stringify(body),
    }),
  )
  expect(res.status).toBe(200)
  return z.object({ id: z.number(), status: commentStatus }).parse(await res.json())
}

const patch = (id: number, status: CommentStatus) => request(`/admin/comments/${id}`, { status })
const statusOf = async (id: number) => {
  const [row] = await db.select({ status: comments.status }).from(comments).where(eq(comments.id, id))
  return row?.status
}

async function setup() {
  const slug = crypto.randomUUID()
  const [entry] = await db.insert(entries).values({ slug, title: "测试", published: true }).returning()
  const [owner] = await db
    .insert(user)
    .values({ id: slug, name: "站长", email: `${slug}@example.com`, role: "owner" })
    .returning()
  const now = new Date()
  const session = spyOn(auth.api, "getSession").mockResolvedValue({
    user: owner!,
    session: {
      id: slug,
      userId: slug,
      token: slug,
      createdAt: now,
      updatedAt: now,
      expiresAt: new Date(now.getTime() + 60000),
    },
  })
  const jobs = new Queue<Jobs[Name], unknown, Name>(`comments-${slug}`, { connection: queue.opts.connection })
  const add = spyOn(queue, "add").mockImplementation((...args) => jobs.add(...args))
  const moderate = spyOn(ai, "moderate").mockResolvedValue(null)
  const broadcast = spyOn(realtime, "broadcast").mockResolvedValue(0)
  const send = spyOn(mail, "sendCommentMail").mockResolvedValue(true)
  const track = spyOn(umami, "trackServer").mockImplementation(() => {})
  const post = (parentId?: number) =>
    request("/comments", {
      entryId: entry!.id,
      parentId,
      author: "读者",
      email: `${crypto.randomUUID()}@example.com`,
      body: "你好",
    })
  return {
    jobs,
    add,
    moderate,
    broadcast,
    send,
    post,
    guest(parentId?: number) {
      session.mockResolvedValueOnce(null)
      return post(parentId)
    },
    async cleanup() {
      for (const spy of [session, add, moderate, broadcast, send, track]) spy.mockRestore()
      await jobs.obliterate()
      await jobs.close()
      await db.delete(entries).where(eq(entries.slug, slug))
      await db.delete(user).where(eq(user.id, slug))
    },
  }
}

let t: Awaited<ReturnType<typeof setup>>
beforeEach(async () => {
  t = await setup()
})
afterEach(() => t.cleanup())

test("AI 等待时并发人工批准，迟到的垃圾判定和重复任务都不重复通知", async () => {
  const { id } = await t.guest()
  const [review] = await t.jobs.getWaiting()
  t.moderate.mockImplementationOnce(async () => {
    const results = await Promise.all([patch(id, "approved"), patch(id, "approved")])
    expect(results.map((c) => c.status)).toEqual(["approved", "approved"])
    return { verdict: "spam", reason: "误判" }
  })
  await runJob(review!)
  await runJob(review!)
  expect(await statusOf(id)).toBe("approved")
  expect(t.add).toHaveBeenCalledTimes(2)
  expect(t.moderate).toHaveBeenCalledTimes(1)
  expect(t.broadcast).not.toHaveBeenCalled()
  await runJob(new Job(t.jobs, "comment.created", { id }))
  const waiting = await t.jobs.getWaiting()
  expect(waiting).toHaveLength(2)
  await runJob(waiting[1]!)
  expect(t.broadcast).toHaveBeenCalledTimes(1)
  expect(t.send).toHaveBeenCalledTimes(1)
})

test("人工标记垃圾后 AI 不能放行，撤回再批准只处理最新通知", async () => {
  const { id } = await t.guest()
  t.moderate.mockImplementationOnce(async () => {
    await patch(id, "spam")
    return null
  })
  await runJob((await t.jobs.getWaiting())[0]!)
  expect(await statusOf(id)).toBe("spam")
  expect(t.add).toHaveBeenCalledTimes(1)
  await patch(id, "approved")
  await patch(id, "spam")
  await patch(id, "approved")
  const [, stale, current] = await t.jobs.getWaiting()
  await runJob(stale!)
  expect(t.broadcast).not.toHaveBeenCalled()
  expect(t.send).not.toHaveBeenCalled()
  await runJob(current!)
  expect(t.broadcast).toHaveBeenCalledTimes(1)
})

test("并发审核只批准一次，人工退回待审后旧任务不能再次放行", async () => {
  const { id } = await t.guest()
  const [review] = await t.jobs.getWaiting()
  await Promise.all([runJob(review!), runJob(review!)])
  expect(await statusOf(id)).toBe("approved")
  expect(t.add).toHaveBeenCalledTimes(2)
  await patch(id, "pending")
  await runJob(review!)
  expect(await statusOf(id)).toBe("pending")
  expect(t.add).toHaveBeenCalledTimes(2)
})

test("旧待审任务入队失败可重试，通知重试跳过已广播和已发的回复邮件", async () => {
  const parent = await t.guest()
  const { id } = await t.guest(parent.id)
  const legacy = new Job(t.jobs, "comment.created", { id })
  t.add.mockRejectedValueOnce(new Error("无法入队"))
  await expect(runJob(legacy)).rejects.toThrow("无法入队")
  expect(await statusOf(id)).toBe("pending")
  await runJob(legacy)
  expect(await statusOf(id)).toBe("approved")
  const notification = (await t.jobs.getWaiting())[2]!
  t.send.mockResolvedValueOnce(true).mockRejectedValueOnce(new Error("邮件失败"))
  await expect(runJob(notification)).rejects.toThrow("邮件失败")
  await runJob((await t.jobs.getJob(notification.id!))!)
  expect(t.broadcast).toHaveBeenCalledTimes(1)
  expect(t.send.mock.calls.map(([, props]) => props.reply)).toEqual([true, false, false])
})

test("站长回复直接通知，已批准的旧任务与新任务共用通知 ID", async () => {
  const parent = await t.guest()
  const { id, status } = await t.post(parent.id)
  expect(status).toBe("approved")
  await runJob(new Job(t.jobs, "comment.created", { id }))
  const jobs = await t.jobs.getWaiting()
  expect(jobs).toHaveLength(2)
  await runJob(jobs[1]!)
  expect(t.moderate).not.toHaveBeenCalled()
  expect(t.broadcast).toHaveBeenCalledTimes(1)
  expect(t.send.mock.calls[0]?.[1].reply).toBe(true)
})
