import { Meilisearch, type EnqueuedTaskPromise } from "meilisearch"
import { and, eq, gt } from "drizzle-orm"
import { entries } from "@driftlog/db"
import { env } from "../env"
import { db } from "./db"

const meili = new Meilisearch({ host: env.MEILI_URL, apiKey: env.MEILI_KEY })
const index = meili.index<ReturnType<typeof toDocument>>("entries")
const BATCH_SIZE = 200
const searchFields = {
  id: entries.id,
  type: entries.type,
  slug: entries.slug,
  title: entries.title,
  tags: entries.tags,
  excerpt: entries.excerpt,
  html: entries.html,
  publishedAt: entries.publishedAt,
}

function toDocument(e: Pick<typeof entries.$inferSelect, keyof typeof searchFields>) {
  return {
    id: e.id,
    type: e.type,
    slug: e.slug,
    title: e.title,
    tags: e.tags,
    excerpt: e.excerpt,
    text: e.html
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .slice(0, 20000),
    publishedAt: e.publishedAt?.getTime() ?? 0,
  }
}

async function waitForSuccess(pending: EnqueuedTaskPromise) {
  const task = await pending.waitTask({ timeout: 60_000 })
  if (task.type === "indexCreation" && task.error?.code === "index_already_exists") return
  if (task.status !== "succeeded")
    throw new Error(`搜索任务 #${task.uid} 未成功：${task.error?.message ?? task.status}`)
}

export async function setupSearch() {
  await waitForSuccess(meili.createIndex("entries", { primaryKey: "id" }))
  await waitForSuccess(
    index.updateSettings({
      searchableAttributes: ["title", "tags", "excerpt", "text"],
      filterableAttributes: ["type"],
      sortableAttributes: ["publishedAt"],
    }),
  )
}

/** 重建全库索引并返回成功写入的条数；传入错误处理函数时跳过失败批次。 */
export async function rebuildSearch(
  onBatchError?: (error: unknown, firstId: number, lastId: number) => void,
) {
  await setupSearch()
  await waitForSuccess(index.deleteAllDocuments())
  let count = 0
  let afterId: number | undefined
  for (;;) {
    const rows = await db
      .select(searchFields)
      .from(entries)
      .where(and(eq(entries.published, true), afterId === undefined ? undefined : gt(entries.id, afterId)))
      .orderBy(entries.id)
      .limit(BATCH_SIZE)
    const last = rows.at(-1)
    if (!last) break
    try {
      await waitForSuccess(index.addDocuments(rows.map(toDocument)))
      count += rows.length
    } catch (error) {
      if (!onBatchError) throw error
      onBatchError(error, rows[0]!.id, last.id)
    }
    if (rows.length < BATCH_SIZE) break
    afterId = last.id
  }
  return count
}

export async function syncSearch(id: number, entry: typeof entries.$inferSelect | undefined) {
  if (entry?.published) await index.addDocuments([toDocument(entry)])
  else await index.deleteDocument(id)
}

export async function search(q: string, limit: number) {
  const r = await index.search(q, {
    limit,
    attributesToRetrieve: ["id", "type", "slug", "title"],
    attributesToCrop: ["text"],
    cropLength: 40,
    attributesToHighlight: ["title", "text"],
    // 控制字符占位，highlight() 转义后换成 <mark>
    highlightPreTag: "\u0001",
    highlightPostTag: "\u0002",
  })
  return r.hits.map((h) => ({
    id: h.id,
    type: h.type,
    slug: h.slug,
    title: highlight(h._formatted?.title ?? h.title),
    snippet: highlight(h._formatted?.text ?? ""),
  }))
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
export const highlight = (s: string) =>
  escapeHtml(s).replaceAll("\u0001", "<mark>").replaceAll("\u0002", "</mark>")
