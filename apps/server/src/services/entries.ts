import { eq } from "drizzle-orm"
import { entries } from "@driftlog/db"
import { renderMarkdown, type Rendered } from "@driftlog/markdown"
import type { EntryInput } from "@driftlog/schema"
import { enqueue } from "../jobs/queue"
import { db } from "../lib/db"
import { extractFileHashes, syncRefsInTx } from "../lib/files"
import { fetchLinkMeta } from "../lib/linkcard"
import { broadcast } from "../lib/realtime"
import { invalidate } from "../lib/redis"

export const renderEntry = (body: string) => renderMarkdown(body, { resolveLinkCard: fetchLinkMeta })

export async function createEntry(input: EntryInput) {
  const rendered = await renderEntry(input.body)
  const entry = await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(entries)
      .values({ ...input, ...rendered, publishedAt: input.published ? new Date() : null })
      .returning()
    await syncRefsInTx(tx, row!.id, extractFileHashes(input.body, input.cover))
    return row!
  })
  await afterSave(entry, true, false)
  return entry
}

export async function updateEntry(id: number, patch: Partial<EntryInput>) {
  const { body, ...fields } = patch
  let rendered: Rendered | undefined
  if (body !== undefined) {
    const [current] = await db.select({ body: entries.body }).from(entries).where(eq(entries.id, id))
    if (!current) return null
    if (body !== current.body) rendered = await renderEntry(body)
  }

  const saved = await db.transaction(async (tx) => {
    const [old] = await tx
      .select({
        body: entries.body,
        cover: entries.cover,
        published: entries.published,
        publishedAt: entries.publishedAt,
      })
      .from(entries)
      .where(eq(entries.id, id))
      .for("update")
    if (!old) return null
    // 编辑器提交整张表单，未重新渲染的正文不能覆盖并发写入的新版本。
    const bodyChanged = rendered !== undefined && body !== old.body
    const publishedAt = fields.published && !old.publishedAt ? new Date() : old.publishedAt
    const [entry] = await tx
      .update(entries)
      .set({ ...fields, ...(bodyChanged ? { body, ...rendered } : {}), publishedAt })
      .where(eq(entries.id, id))
      .returning()
    if (!entry) return null
    if (bodyChanged || entry.cover !== old.cover)
      await syncRefsInTx(tx, id, extractFileHashes(entry.body, entry.cover))
    return { entry, bodyChanged, wasPublished: old.published }
  })
  if (!saved) return null
  await afterSave(saved.entry, saved.bodyChanged, saved.wasPublished)
  return saved.entry
}

async function afterSave(entry: typeof entries.$inferSelect, bodyChanged: boolean, wasPublished: boolean) {
  await invalidate()
  await enqueue("entry.saved", { id: entry.id, bodyChanged })
  if (entry.published && !wasPublished)
    await broadcast({
      type: "entry.published",
      entryId: entry.id,
      entryType: entry.type,
      slug: entry.slug,
      title: entry.title,
    })
}

export async function deleteEntry(id: number) {
  const [entry] = await db.delete(entries).where(eq(entries.id, id)).returning({ id: entries.id })
  if (!entry) return false
  await invalidate()
  await enqueue("entry.saved", { id, bodyChanged: false })
  return true
}
