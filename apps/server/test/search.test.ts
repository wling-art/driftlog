import { expect, test } from "bun:test"
import { eq } from "drizzle-orm"
import { entries } from "@driftlog/db"
import { env } from "../src/env"
import { db } from "../src/lib/db"
import { highlight } from "../src/lib/search"

test("搜索高亮先转义再加 <mark>", () => {
  expect(highlight("<img src=x onerror=alert(1)> \u0001命中\u0002")).toBe(
    "&#60;img src=x onerror=alert(1)&#62; <mark>命中</mark>",
  )
})

test("重建按 ID 分批写入原生和迁移的已发布内容，等待任务完成并报告失败", async () => {
  const prefix = crypto.randomUUID()
  const batches: unknown[][] = []
  const pending = new Set<number>()
  let uid = 0
  let failWrites = false
  let failedTask: number | undefined
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(req) {
      const path = new URL(req.url).pathname
      if (path.startsWith("/tasks/")) {
        const id = Number(path.split("/").at(-1))
        pending.delete(id)
        return Response.json({ uid: id, status: id === failedTask ? "failed" : "succeeded" })
      }
      pending.add(++uid)
      if (req.method === "POST" && path === "/indexes/entries/documents") {
        const batch: unknown = await req.json()
        if (!Array.isArray(batch)) return new Response(null, { status: 400 })
        batches.push(batch)
        if (failWrites) failedTask = uid
      }
      return Response.json({ taskUid: uid })
    },
  })
  const reindex = () =>
    Bun.spawn(["bun", require.resolve("../src/cli/reindex")], {
      env: { PATH: Bun.env.PATH!, DATABASE_URL: env.DATABASE_URL, MEILI_URL: server.url.href },
      stdout: "ignore",
      stderr: "ignore",
    }).exited
  const rows = Array.from({ length: 202 }, (_, i) => ({
    title: prefix,
    slug: `${prefix}-${i}`,
    legacyId: i === 0 ? prefix : null,
    published: i !== 1,
    html: "<p>正文</p>",
  }))
  try {
    await db.insert(entries).values(rows)
    expect(await reindex()).toBe(0)
    expect(pending.size).toBe(0)
    expect(batches.length).toBeGreaterThan(1)
    expect(batches.some((batch) => batch.length > 1)).toBe(true)
    const docs = batches
      .flat()
      .filter((d) => typeof d === "object" && d !== null && "title" in d && d.title === prefix)
    expect(docs).toEqual(
      rows.filter((r) => r.published).map(({ slug }) => expect.objectContaining({ slug, text: " 正文 " })),
    )
    failWrites = true
    expect(await reindex()).not.toBe(0)
    expect(failedTask).toBeDefined()
  } finally {
    await server.stop(true)
    await db.delete(entries).where(eq(entries.title, prefix))
  }
})
