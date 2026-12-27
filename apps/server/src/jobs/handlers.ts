import type { Job } from "bullmq"
import { eq, sql } from "drizzle-orm"
import { comments, entries, translations, user } from "@driftlog/db"
import { entryPath } from "@driftlog/schema"
import { env } from "../env"
import { db } from "../lib/db"
import { getAiSettings, summarize } from "../lib/ai"
import { saveTranslation, translateEntry } from "../lib/translate"
import { syncSearch } from "../lib/search"
import { scanOrphans } from "../lib/files"
import { createBackup } from "../lib/backup"
import { sendCommentMail } from "../lib/mail"
import { broadcast } from "../lib/realtime"
import { invalidate } from "../lib/redis"
import { getApprovedComment, moderateComment } from "../services/comments"
import { enqueueTranslate, type Jobs, type Name } from "./queue"

type QueueJob<N extends Name> = Job<Jobs[N], unknown, N>

const handlers: { [N in Name]: (job: QueueJob<N>) => Promise<unknown> } = {
  async "entry.saved"({ data: { id, bodyChanged } }) {
    const [e] = await db.select().from(entries).where(eq(entries.id, id))
    await syncSearch(id, e)
    if (!e?.published) return
    const ai = await getAiSettings()
    if (ai.summary.enabled && e.type !== "page" && (!e.summary || bodyChanged)) {
      const summary = await summarize(e.title, e.body)
      if (summary) {
        await db
          .update(entries)
          .set({ summary, updatedAt: sql`${entries.updatedAt}` })
          .where(eq(entries.id, id))
        await invalidate()
      }
    }
    if (ai.translation.enabled) {
      const rows = await db
        .select({ lang: translations.lang })
        .from(translations)
        .where(eq(translations.entryId, id))
      const have = new Set(rows.map((t) => t.lang))
      for (const lang of ai.translation.languages)
        if (bodyChanged || !have.has(lang)) await enqueueTranslate(id, lang)
    }
  },

  async "comment.created"(job) {
    const { data } = job
    if (data.action !== "notify")
      return moderateComment(data.id, data.action === "moderate" ? data.version : undefined)

    const markSent = (sent: NonNullable<typeof data.sent>) => job.updateData({ ...data, sent })
    if (data.sent === "owner") return
    const c = await getApprovedComment(data.id, data.version)
    if (!c) return
    if (!data.sent) {
      await invalidate()
      await broadcast({ type: "comment.created", entryId: c.entryId, commentId: c.id })
      await markSent("broadcast")
    }

    const [e] = await db.select().from(entries).where(eq(entries.id, c.entryId))
    if (!e) return
    const url = `${env.BLOG_URL}${entryPath(e.type, e.slug)}#comment-${c.id}`
    const base = { title: e.title, author: c.author, body: c.body, url }
    const [owner] = await db.select({ email: user.email }).from(user).where(eq(user.role, "owner"))
    const ownerEmail = env.OWNER_EMAIL ?? owner?.email
    const [parent] = c.parentId ? await db.select().from(comments).where(eq(comments.id, c.parentId)) : []
    if (parent && parent.email !== c.email && data.sent !== "reply") {
      await sendCommentMail(parent.email, { ...base, reply: true })
      await markSent("reply")
    }
    if (ownerEmail && ownerEmail !== c.email && ownerEmail !== parent?.email) {
      await sendCommentMail(ownerEmail, { ...base, reply: false })
      await markSent("owner")
    }
  },

  async translate({ data: { id, lang } }) {
    const [e] = await db.select().from(entries).where(eq(entries.id, id))
    if (!e) return
    const t = await translateEntry(e.title, e.body, lang)
    await saveTranslation(id, lang, t)
  },

  "orphan.scan": () => scanOrphans(),
  backup: () => createBackup(),
}

export const runJob = <N extends Name>(job: QueueJob<N>) => handlers[job.name](job)
