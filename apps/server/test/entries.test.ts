import { expect, spyOn, test } from "bun:test"
import { Job } from "bullmq"
import { eq, inArray, sql } from "drizzle-orm"
import { z } from "zod"
import { entries, fileRefs, files } from "@driftlog/db"
import { app } from "../src/app"
import { auth } from "../src/auth"
import { queue } from "../src/jobs/queue"
import { db } from "../src/lib/db"
import { invalidate } from "../src/lib/redis"

async function request(path: string, init?: RequestInit): Promise<unknown> {
  const res = await app.handle(new Request(`http://localhost${path}`, init))
  expect(res.status).toBe(200)
  return res.json()
}

async function list(path: string) {
  return z.array(z.looseObject({ slug: z.string() })).parse(await request(`/entries/${path}`))
}

test("订阅先排除页面和草稿再取最近 30 条，全量源和元数据各自缓存", async () => {
  const prefix = crypto.randomUUID()
  const entry = (n: number, day: number) => ({
    slug: `${prefix}-${n}`,
    title: `标题 ${n}`,
    html: `<p>${n}</p>`,
    published: true,
    publishedAt: new Date(Date.UTC(2100, 0, day)),
  })
  const rows = await db
    .insert(entries)
    .values([
      { ...entry(0, 2), type: "note" },
      ...Array.from({ length: 30 }, (_, i) => entry(i + 1, 1)),
      { ...entry(31, 3), type: "page" },
      { ...entry(32, 4), published: false },
    ])
    .returning()
  const ids = rows.map((e) => e.id)
  try {
    await invalidate()
    const full = (await list("feed")).filter((e) => e.slug.startsWith(prefix))
    const recent = await list("feed?scope=recent")
    const metadata = (await list("metadata")).filter((e) => e.slug.startsWith(prefix))
    const published = [rows[31]!, rows[0]!, ...rows.slice(1, 31).reverse()]
    expect(full.map((e) => e.html)).toEqual(published.map((e) => e.html))
    expect(recent).toEqual(full.slice(1, 31))
    expect(metadata).toEqual(
      published.map(({ type, slug, title, publishedAt, updatedAt }) => ({
        type,
        slug,
        title,
        publishedAt: publishedAt?.toISOString(),
        updatedAt: updatedAt.toISOString(),
      })),
    )
    const views = await db.select({ n: entries.views }).from(entries).where(inArray(entries.id, ids))
    expect(views.every(({ n }) => n === 0)).toBe(true)
  } finally {
    await db.delete(entries).where(inArray(entries.id, ids))
    await invalidate()
  }
})

test("同一时间的前后篇按归档顺序相邻，跳过草稿和其他类型", async () => {
  const prefix = crypto.randomUUID()
  const post = (title: string, day = 2) => ({
    title,
    slug: `${prefix}-${title}`,
    published: true,
    publishedAt: new Date(Date.UTC(2100, 0, day)),
  })
  const rows = await db
    .insert(entries)
    .values([
      post("newer", 3),
      post("a"),
      { ...post("draft"), published: false },
      post("b"),
      { ...post("note"), type: "note" },
      post("c"),
      post("older", 1),
    ])
    .returning({ id: entries.id })
  try {
    await invalidate()
    const archive = (await list("index?type=post")).filter((e) => e.slug.startsWith(prefix))
    expect(archive.map((e) => e.title)).toEqual(["newer", "c", "b", "a", "older"])
    for (const i of [1, 2, 3]) {
      const detail = await request(`/entries/slug/${archive[i]!.slug}?type=post`)
      expect(detail).toMatchObject({
        prev: { slug: archive[i + 1]!.slug },
        next: { slug: archive[i - 1]!.slug },
      })
    }
  } finally {
    await db.delete(entries).where(
      inArray(
        entries.id,
        rows.map((e) => e.id),
      ),
    )
    await invalidate()
  }
})

test("新建、清空封面和修改正文同步引用，仅改标题不重写引用但仍失效缓存并入队", async () => {
  const slug = crypto.randomUUID()
  const hash = slug.replaceAll("-", "").repeat(2)
  const cover = `/files/${hash.slice(0, 2)}/${hash}.webp`
  const now = new Date()
  const session = spyOn(auth.api, "getSession").mockResolvedValue({
    user: {
      id: slug,
      role: "owner",
      email: "owner@example.com",
      name: "站长",
      emailVerified: true,
      createdAt: now,
      updatedAt: now,
    },
    session: {
      id: slug,
      userId: slug,
      token: slug,
      expiresAt: new Date(now.getTime() + 60000),
      createdAt: now,
      updatedAt: now,
    },
  })
  const jobs = spyOn(queue, "add").mockImplementation(async (name, data) => new Job(queue, name, data))
  const save = (body: object, id?: number) =>
    request(`/admin/entries${id ? `/${id}` : ""}`, {
      method: id ? "PATCH" : "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    })
  try {
    const [file] = await db
      .insert(files)
      .values({ hash, key: cover, name: "a", mime: "image/webp", size: 1 })
      .returning()
    const { id } = z
      .object({ id: z.number() })
      .parse(await save({ slug, title: "原题", published: true, cover }))
    // xmin 随引用行重建而变化，即使文件 ID 不变。
    const refs = () =>
      db
        .select({ fileId: fileRefs.fileId, version: sql<string>`xmin::text` })
        .from(fileRefs)
        .where(eq(fileRefs.entryId, id))
    const initial = await refs()
    expect(initial).toMatchObject([{ fileId: file!.id }])
    const title = async () => (await list("metadata")).find((e) => e.slug === slug)?.title
    expect(await title()).toBe("原题")
    await save({ title: "新题", body: "", cover }, id)
    expect(await title()).toBe("新题")
    expect(await refs()).toEqual(initial)
    await save({ cover: null }, id)
    expect(await refs()).toEqual([])
    await save({ body: `![](${cover})` }, id)
    expect(await refs()).toMatchObject([{ fileId: file!.id }])
    expect(jobs).toHaveBeenCalledTimes(4)
    for (const [i, bodyChanged] of [true, false, false, true].entries()) {
      expect(jobs).toHaveBeenNthCalledWith(i + 1, "entry.saved", { id, bodyChanged })
    }
  } finally {
    session.mockRestore()
    jobs.mockRestore()
    await db.delete(entries).where(eq(entries.slug, slug))
    await db.delete(files).where(eq(files.hash, hash))
    await invalidate()
  }
}, 20_000)
