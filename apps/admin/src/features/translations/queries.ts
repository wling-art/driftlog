import { queryOptions, type QueryClient } from "@tanstack/react-query"
import { api, unwrap } from "@/lib/api"

const loadOverview = () => unwrap(api.admin.translations.get())
export type Item = Awaited<ReturnType<typeof loadOverview>>["items"][number]

export const translationsQuery = queryOptions({
  queryKey: ["translations"],
  queryFn: loadOverview,
  staleTime: 0,
  refetchInterval: (q) =>
    q.state.data?.items.some((i) => Object.values(i.jobs).some((j) => j.state !== "failed")) ? 3000 : false,
})

export const queueQuery = queryOptions({
  queryKey: ["ai-queue"],
  queryFn: () => unwrap(api.admin.queue.get()),
  staleTime: 0,
  refetchInterval: (q) => {
    const c = q.state.data?.counts
    return c && c.active + c.queued > 0 ? 3000 : 15000
  },
})

// 机翻入队时译文还没变，打开抽屉时再取最新版本，编辑期间不跟随列表轮询。
export const translationQuery = (id: number, lang: string) =>
  queryOptions({
    queryKey: ["translation", id, lang],
    queryFn: ({ signal }) => unwrap(api.admin.translations({ id })({ lang }).get({ fetch: { signal } })),
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })

export function refreshTranslations(qc: QueryClient, changed?: { id: number; lang: string }) {
  // 保存和删除只返回 ok，不能用响应替换详情。
  if (changed) qc.removeQueries({ queryKey: translationQuery(changed.id, changed.lang).queryKey })
  void qc.invalidateQueries({ queryKey: translationsQuery.queryKey })
  void qc.invalidateQueries({ queryKey: queueQuery.queryKey })
}
