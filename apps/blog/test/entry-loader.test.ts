import { beforeEach, expect, mock, spyOn, test } from "bun:test"
import { QueryClient } from "@tanstack/react-query"
import { isNotFound, isRedirect } from "@tanstack/react-router"
import { loadEntry } from "../src/features/entries/loader"
import { mockApi } from "./mock-api"

const fail = (status: number) => Response.json("请求失败", { status })
const detail = mock((_url: string) => fail(404))
const resolve = mock((_url: string) => fail(404))
mockApi(({ pathname, search }) =>
  pathname === "/entries/resolve" ? resolve(search) : detail(pathname + search),
)

let qc: QueryClient
beforeEach(() => {
  qc = new QueryClient({ defaultOptions: { queries: { staleTime: 60_000, retry: false } } })
  detail.mockClear()
  resolve.mockClear()
})

test("详情带上译文语言，缓存过期后重访能读到修改", async () => {
  const now = spyOn(Date, "now").mockReturnValue(100_000)
  try {
    detail
      .mockReturnValueOnce(Response.json({ title: "初版" }))
      .mockReturnValueOnce(Response.json({ title: "修订版" }))
    const visit = () => loadEntry(qc, "post", "hello", "ja")
    expect((await visit()).title).toBe("初版")
    expect(detail).toHaveBeenCalledWith("/entries/slug/hello?type=post&lang=ja")
    expect((await visit()).title).toBe("初版")
    now.mockReturnValue(160_001)
    expect((await visit()).title).toBe("修订版")
    expect(resolve).not.toHaveBeenCalled()
  } finally {
    now.mockRestore()
  }
})

test("手记旧 slug 301 到同类新地址", async () => {
  resolve.mockReturnValueOnce(Response.json({ slug: "new" }))
  const result = await loadEntry(qc, "note", "old").catch((e: unknown) => e)
  expect(resolve).toHaveBeenCalledWith("?type=note&slug=old")
  if (!isRedirect(result)) throw new Error("没有重定向")
  expect(result.status).toBe(301)
  expect(result.headers.get("Location")).toBe("/notes/new")
})

test("详情和旧 slug 都不存在才返回路由 404", async () => {
  const result = await loadEntry(qc, "page", "gone").catch((e: unknown) => e)
  expect(resolve).toHaveBeenCalledWith("?type=page&slug=gone")
  expect(isNotFound(result)).toBe(true)
})

test("详情的非 404 错误直接抛出，不查旧 slug", async () => {
  detail.mockReturnValueOnce(fail(503))
  await expect(loadEntry(qc, "post", "hello")).rejects.toMatchObject({ status: 503 })
  expect(resolve).not.toHaveBeenCalled()
})

test("解析旧 slug 的非 404 错误不能当成页面不存在", async () => {
  resolve.mockReturnValueOnce(fail(500))
  await expect(loadEntry(qc, "page", "old")).rejects.toMatchObject({ status: 500 })
})
