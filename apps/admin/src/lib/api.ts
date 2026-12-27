import { queryOptions, skipToken } from "@tanstack/react-query"
import { ApiError, createClient, entryPath, type EntryType, unwrap } from "@driftlog/client"
import { createAuthClient } from "better-auth/react"
import { passkeyClient } from "@better-auth/passkey/client"

export const API_URL = (import.meta.env.VITE_API_URL ?? "http://localhost:3900").replace(/\/$/, "")
export const BLOG_URL = (import.meta.env.VITE_BLOG_URL ?? "http://localhost:5173").replace(/\/$/, "")

export const api = createClient(API_URL)
export const auth = createAuthClient({ baseURL: API_URL, plugins: [passkeyClient()] })
export { unwrap }

export const meQuery = queryOptions({
  queryKey: ["me"],
  queryFn: () => unwrap(api.admin.me.get()),
  staleTime: 300_000,
})
export const badgesQuery = queryOptions({
  queryKey: ["admin-badges"],
  queryFn: async ({ client }) => {
    try {
      return await unwrap(api.admin.badges.get())
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 404)) throw e
      // 前后台独立发布，旧 API 没有角标接口时复用原有查询缓存。
      const [stats, links] = await Promise.all([client.fetchQuery(statsQuery), client.fetchQuery(linksQuery)])
      return { comments: stats.pendingComments, links: links.pending }
    }
  },
})
export const statsQuery = queryOptions({ queryKey: ["stats"], queryFn: () => unwrap(api.admin.stats.get()) })
export const siteQuery = queryOptions({ queryKey: ["site"], queryFn: () => unwrap(api.site.get()) })
const fetchCategories = () => unwrap(api.admin.categories.get())
export type Category = Awaited<ReturnType<typeof fetchCategories>>[number]
export const categoriesQuery = queryOptions({ queryKey: ["admin-categories"], queryFn: fetchCategories })
export const topicsQuery = queryOptions({
  queryKey: ["admin-topics"],
  queryFn: () => unwrap(api.admin.topics.get()),
})
export const linksQuery = queryOptions({
  queryKey: ["admin-links"],
  queryFn: () => unwrap(api.admin.links.get()),
})
export const entriesKey = ["admin-entries"] as const
export const entryQuery = (id: number | null) =>
  queryOptions({
    queryKey: ["admin-entry", id],
    queryFn: id === null ? skipToken : () => unwrap(api.admin.entries({ id }).get()),
  })

export const blogPath = (type: EntryType, slug: string) => `${BLOG_URL}${entryPath(type, slug)}`

export const formatBytes = (n: number) => {
  const units = ["B", "KB", "MB", "GB"]
  let i = 0
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024
    i++
  }
  return `${n.toFixed(i ? 1 : 0)} ${units[i]}`
}

export const formatTime = (d: string | Date | null | undefined) =>
  d
    ? new Date(d).toLocaleString("zh-CN", {
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "—"
