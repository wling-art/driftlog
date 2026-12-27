import { expect, test } from "bun:test"
import { QueryClient, type QueryKey } from "@tanstack/react-query"
import { entriesQuery, entryQuery, indexQuery, invalidateEntryLists } from "../src/lib/api"

test("发布只让同类首页列表和全部归档筛选失效，不影响详情", async () => {
  const qc = new QueryClient()
  const posts: QueryKey[] = [
    entriesQuery("post").queryKey,
    indexQuery("post").queryKey,
    indexQuery("post", { category: "tech" }).queryKey,
    indexQuery("post", { tag: "web" }).queryKey,
  ]
  const notes: QueryKey[] = [
    entriesQuery("note").queryKey,
    indexQuery("note").queryKey,
    indexQuery("note", { topic: "life" }).queryKey,
  ]
  const detail: QueryKey = entryQuery("post", "hello").queryKey
  for (const key of [...posts, ...notes, detail]) qc.setQueryData(key, {})

  await invalidateEntryLists(qc, "post")
  for (const key of posts) expect(qc.getQueryState(key)?.isInvalidated).toBe(true)
  for (const key of [...notes, detail]) expect(qc.getQueryState(key)?.isInvalidated).toBe(false)

  await invalidateEntryLists(qc, "note")
  for (const key of notes) expect(qc.getQueryState(key)?.isInvalidated).toBe(true)
})
