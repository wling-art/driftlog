import { expect, test } from "bun:test"
import { QueryClient, QueryObserver, type QueryKey } from "@tanstack/react-query"
import {
  queueQuery,
  refreshTranslations,
  translationQuery,
  translationsQuery,
} from "../src/features/translations/queries"

const original = { title: "旧译文", body: "正文", html: "<p>正文</p>", editable: true, model: null }

test("保存或删除只清除对应译文，列表和队列一起刷新", () => {
  const qc = new QueryClient()
  const changed = translationQuery(1, "en").queryKey
  const otherLanguage = translationQuery(1, "ja").queryKey
  const otherEntry = translationQuery(2, "en").queryKey
  const lists: QueryKey[] = [translationsQuery.queryKey, queueQuery.queryKey]
  for (const key of lists) qc.setQueryData(key, {})
  for (const key of [changed, otherLanguage, otherEntry]) qc.setQueryData(key, original)

  refreshTranslations(qc, { id: 1, lang: "en" })
  expect(qc.getQueryData(changed)).toBeUndefined()
  expect(qc.getQueryData(otherLanguage)).toEqual(original)
  expect(qc.getQueryData(otherEntry)).toEqual(original)
  for (const key of lists) expect(qc.getQueryState(key)?.isInvalidated).toBe(true)
})

test("机翻排队期间打开不受队列刷新干扰，完成后 30 秒内重开也能读到新稿", async () => {
  const qc = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000 } } })
  let server = original
  const detail = { ...translationQuery(1, "en"), queryFn: async () => server }
  const observer = new QueryObserver(qc, detail)
  const close = observer.subscribe(() => {})
  try {
    expect(await qc.fetchQuery(detail)).toEqual(original)
    server = { ...original, title: "新译文" }
    refreshTranslations(qc)
    expect(observer.getCurrentResult().isFetching).toBe(false)
    expect(observer.shouldFetchOnWindowFocus()).toBe(false)
    expect(observer.shouldFetchOnReconnect()).toBe(false)
  } finally {
    close()
  }
  expect(await qc.fetchQuery(detail)).toEqual(server)
})
