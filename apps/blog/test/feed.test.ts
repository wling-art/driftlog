import { expect, mock, test } from "bun:test"

import { atom, rss, sitemap } from "../src/server/feed"
import { site } from "../src/lib/site"
import { mockApi } from "./mock-api"

const recent = [
  {
    type: "post",
    slug: "a&b",
    title: "A & <B>",
    html: "<p>x ]]> y</p>",
    excerpt: "e",
    summary: null,
    updatedAt: "2026-01-02T00:00:00.000Z",
    publishedAt: "2026-01-01T00:00:00.000Z",
  },
  {
    type: "note",
    slug: "1",
    title: "手记",
    html: "<p>n</p>",
    excerpt: "n",
    summary: "s",
    updatedAt: "2026-01-03T00:00:00.000Z",
    publishedAt: null,
  },
]
const metadata = [
  ...recent.map(({ type, slug, title, publishedAt, updatedAt }) => ({
    type,
    slug,
    title,
    publishedAt,
    updatedAt,
  })),
  {
    type: "page",
    slug: "about",
    title: "关于",
    updatedAt: "2026-01-04T00:00:00.000Z",
    publishedAt: null,
  },
]
const feed = mock((_scope: string | null) => Response.json(recent))
const getMetadata = mock(() => Response.json(metadata))

mockApi(({ pathname, searchParams }) => {
  if (pathname === "/site")
    return Response.json({ title: "站名", description: "描述", owner: { name: "作者" } })
  if (pathname === "/entries/feed") return feed(searchParams.get("scope"))
  if (pathname === "/entries/metadata") return getMetadata()
  throw new Error(pathname)
})

test("sitemap 列出固定页面和全部内容，地址转义", async () => {
  feed.mockClear()
  const xml = await (await sitemap()).text()
  expect(feed).not.toHaveBeenCalled()
  for (const p of ["/posts", "/notes", "/projects", "/friends", "/thinking", "/says"])
    expect(xml).toContain(`<loc>${site.url}${p}</loc>`)
  expect(xml).toContain(`<loc>${site.url}/posts/a&amp;b</loc>`)
  expect(xml).toContain(`<loc>${site.url}/notes/1</loc>`)
  expect(xml).toContain(`<loc>${site.url}/about</loc>`)
})

test("RSS 和 Atom 都只请求最近的订阅内容", async () => {
  for (const render of [rss, atom]) {
    feed.mockClear()
    await render()
    expect(feed).toHaveBeenCalledTimes(1)
    expect(feed).toHaveBeenCalledWith("recent")
  }
})

test("RSS 标题转义，正文里的 ]]> 不会提前结束 CDATA", async () => {
  const res = await rss()
  expect(res.headers.get("content-type")).toStartWith("application/rss+xml")
  const xml = await res.text()
  expect(xml).toContain("<title>A &amp; &lt;B&gt;</title>")
  expect(xml).toContain("<![CDATA[<p>x ]]]]><![CDATA[> y</p>]]>")
})

test("旧 API 没有元数据接口、忽略订阅筛选时仍保留站点地图和订阅范围", async () => {
  getMetadata.mockReturnValueOnce(Response.json("NOT_FOUND", { status: 404 }))
  const full = [metadata[2], ...Array.from({ length: 31 }, () => recent[0])]
  feed.mockReturnValueOnce(Response.json(full))
  expect(await (await sitemap()).text()).toContain("/about</loc>")
  feed.mockReturnValueOnce(Response.json(full))
  const xml = await (await rss()).text()
  expect(xml).not.toContain("关于")
  expect(xml.match(/<item>/g)).toHaveLength(30)
})

test("Atom 的摘要优先用 AI 摘要", async () => {
  const xml = await (await atom()).text()
  expect(xml).toContain("<summary>s</summary>")
  expect(xml).toContain("<summary>e</summary>")
})
