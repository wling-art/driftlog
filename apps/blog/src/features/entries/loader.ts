import type { QueryClient } from "@tanstack/react-query"
import { notFound, redirect } from "@tanstack/react-router"
import { unwrap } from "@driftlog/client"
import { api, entryQuery, isNotFound } from "@/lib/api"
import { entryPath, type EntryType } from "@/lib/site"

/** loadEntry 在详情返回 404 时解析旧 slug，找到就 301 到新地址。 */
export async function loadEntry(qc: QueryClient, type: EntryType, slug: string, lang?: string) {
  try {
    return await qc.fetchQuery(entryQuery(type, slug, lang))
  } catch (e) {
    if (!isNotFound(e)) throw e
  }

  const moved = await unwrap(api.entries.resolve.get({ query: { type, slug } })).catch((e) => {
    if (isNotFound(e)) throw notFound()
    throw e
  })
  throw redirect({ href: entryPath(type, moved.slug), statusCode: 301 })
}
