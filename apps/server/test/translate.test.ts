import { expect, test } from "bun:test"
import { eq } from "drizzle-orm"
import { entries, translations } from "@driftlog/db"
import { db } from "../src/lib/db"
import { cached } from "../src/lib/redis"
import { checkStructure, saveTranslation } from "../src/lib/translate"

const src = `# 标题

正文 [链接](https://a.com) 与 https://b.com

\`\`\`ts
const x = 1 // 注释
\`\`\`

:::info
提示
:::
`

test("结构一致的译文通过", () => {
  const out = src.replace("正文", "Body").replace("提示", "Note").replace("# 标题", "# Title")
  expect(checkStructure(src, out)).toEqual([])
})

test("代码块被改动、链接丢失、标题缺失都能查出来", () => {
  const out = src
    .replace("// 注释", "// comment")
    .replace("https://a.com", "https://x.com")
    .replace("# 标题\n", "")
  const problems = checkStructure(src, out)
  expect(problems.some((p) => p.includes("code block #1"))).toBe(true)
  expect(problems.some((p) => p.includes("links"))).toBe(true)
  expect(problems.some((p) => p.includes("headings"))).toBe(true)
})

test("缺少 ::: 指令行会报", () => {
  expect(checkStructure(src, src.replace(":::info\n", "").replace("\n:::\n", "\n"))[0]).toContain("directive")
})

test("保存译文后刷新缓存，人工覆盖时重新渲染并清除模型", async () => {
  const slug = crypto.randomUUID()
  const [entry] = await db.insert(entries).values({ title: "原文", slug }).returning({ id: entries.id })
  if (!entry) throw new Error("测试文章创建失败")
  const { id } = entry
  const load = () =>
    cached(`test:${slug}`, 30, async () => db.select().from(translations).where(eq(translations.entryId, id)))
  try {
    expect(await load()).toEqual([])
    const generated = { title: "Title", body: "**Draft**", model: "test-model" }
    await saveTranslation(id, "en", generated)
    const [draft] = await load()
    expect(draft).toMatchObject({ ...generated, lang: "en" })
    expect(draft?.html).toContain("<strong>Draft</strong>")

    const manual = { title: "Edited", body: "**Final**", model: null }
    await saveTranslation(id, "en", manual)
    const [edited] = await load()
    expect(edited).toMatchObject({ ...manual, lang: "en" })
    expect(edited?.html).toContain("<strong>Final</strong>")
  } finally {
    await db.delete(entries).where(eq(entries.id, id))
  }
})
