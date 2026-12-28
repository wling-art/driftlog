import { expect, test, type Page } from "@playwright/test"
import { e2e } from "./env"

const { blog: BLOG, write } = e2e
const slug = `e2e-${Date.now()}`
const snippet = `const stop = "${"旧车站".repeat(24)}"\n\n  console.log(stop)`

test.describe.configure({ mode: "serial" })

test.beforeEach(async ({ context }) => {
  // 前端即使跑在隔离端口，漏配 VITE_API_URL 仍会向开发 API 写入。
  await context.route("**/*", async (route, request) => {
    const origin = new URL(request.url()).origin
    if (["GET", "HEAD", "OPTIONS"].includes(request.method()) || origin === write?.api) {
      return route.continue()
    }
    await route.abort("blockedbyclient")
    const hint = write ? `请将 VITE_API_URL 设为 ${write.api}` : "当前是只读模式"
    throw new Error(`已拦截向 ${origin} 的写请求：${hint}。`)
  })
})

async function holdRequest(page: Page, url: string) {
  const gate = Promise.withResolvers<void>()
  await page.route(url, async (route) => {
    await gate.promise
    await route.fallback()
  })
  return gate.resolve
}

async function login(page: Page, { admin, email, password }: NonNullable<typeof write>) {
  await page.goto(admin)
  await expect(page).toHaveURL(/\/login/)
  await page.fill("#email", email)
  await page.fill("#password", password)
  await page.click("button[type=submit]")
  await expect(page.getByRole("heading", { name: "概览" })).toBeVisible()
}

test("后台：登录、实时预览、发布、编辑保存后立即重新打开", async ({ page }) => {
  if (!write) return test.skip(true, "只读模式不登录后台")
  await login(page, write)
  await page.goto(`${write.admin}/entries/new?type=post`)
  const title = page.getByLabel("标题")
  await title.fill("端到端测试（初稿）")
  await page.locator(".cm-content").click()
  await page.keyboard.insertText(
    `## 小标题

这是==重点==。

~~~ts
${snippet}
~~~

~~~
站点

  终点
~~~

## 第二节

~~~mermaid
graph LR; A-->B
~~~`,
  )
  await page.getByRole("tab", { name: "预览" }).click()
  const preview = page.locator(".md-preview")
  await expect(preview).toHaveCount(1)
  await expect(preview.locator("mark")).toBeVisible()
  await expect(preview.locator("mark")).toHaveText("重点")
  await page.getByPlaceholder("hello-world").fill(slug)
  await page.getByRole("switch", { name: "发布" }).click()
  const save = page.getByRole("button", { name: /保存/ })
  const published = page.waitForResponse(
    (res) => res.request().method() === "POST" && new URL(res.url()).pathname === "/admin/entries",
  )
  await save.click()
  expect((await published).ok()).toBe(true)
  await expect(page.getByText("已保存并发布")).toBeVisible()
  await expect(page).toHaveURL(/\/entries\/\d+$/)

  await expect(page.getByRole("link", { name: "查看", exact: true })).toBeVisible()
  await title.fill("端到端测试")
  await save.click()
  await expect(page.getByText("已保存", { exact: true })).toBeVisible()
  // 走站内导航保留查询缓存，刷新页面会掩盖重新打开读到旧稿的问题。
  await page.getByRole("link", { name: "文章", exact: true }).click()
  const row = page.getByRole("row").filter({ hasText: slug })
  await row.getByRole("link", { name: "端到端测试", exact: true }).click()
  await expect(title).toHaveValue("端到端测试")
})

test("博客：首页、文章、目录、评论", async ({ page }) => {
  await page.goto(BLOG)
  await expect(page.locator(".win").first()).toBeVisible()
  // 时钟出现 = 已水合；开始菜单能打开，Esc 收起
  await expect(page.locator("time.clock")).toBeVisible()
  await page.getByRole("button", { name: "开始菜单" }).click()
  await expect(
    page.getByRole("navigation", { name: "栏目" }).getByRole("link", { name: /手记/ }),
  ).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(page.locator(".start-menu")).toHaveCount(0)
  // 桌面图标「文章」进文章栏目
  await page.getByRole("navigation", { name: "本页目录" }).getByRole("link", { name: "文章" }).click()
  await expect(page.locator("#posts")).toBeVisible()

  if (!write) return
  const release = await holdRequest(page, `**/entries/slug/${slug}?*`)
  let left: number
  try {
    await page.locator(`.archive-row[href="/posts/${slug}"]`).click()
    await expect(page.locator("#opening-title")).toHaveText("端到端测试")
    left = await page.locator("#opening-title").evaluate((el) => el.getBoundingClientRect().left)
    await expect(page.locator("#article")).toBeHidden()
  } finally {
    release()
  }
  await expect(page.locator("#article-title")).toHaveText("端到端测试")
  const chapter = page.getByRole("navigation", { name: "文章目录" }).getByRole("link", { name: "小标题" })
  await expect(chapter).toHaveAttribute("aria-current", "location")
  await chapter.hover()
  const { color, background } = await chapter.evaluate((el) => {
    const style = getComputedStyle(el)
    return { color: style.color, background: style.backgroundColor }
  })
  expect(color).not.toBe(background)
  expect(await page.locator("#article-title").evaluate((el) => el.getBoundingClientRect().left)).toBe(left)
  // 任务栏路径
  await expect(page.getByRole("navigation", { name: "你在这里" })).toContainText("端到端测试")

  await expect(page.locator("#article pre.mermaid svg")).toBeVisible()
  await expect(page.locator("#article .code-bar")).toHaveCount(2)
  await expect(page.locator("#article pre:not(.shiki) > code > .line")).toHaveCount(3)
  const block = page.locator("#article pre.shiki")
  await expect(block.locator(".code-bar")).toContainText("3 行")
  await block.press("ArrowRight")
  await expect.poll(() => block.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0)
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: BLOG })
  await block.getByRole("button", { name: "复制第 1 段代码" }).click()
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(snippet)

  // 评论默认最小化，点任务栏的「评论」打开浮窗
  await expect(page.getByRole("textbox", { name: "写评论" })).toHaveCount(0)
  await expect(page.locator("time.clock")).toBeVisible()
  const task = page.locator("#comments-task")
  await task.click()
  const float = page.getByRole("dialog", { name: /^评论：/ })
  await expect(float).toBeVisible()

  // 开始写才出现名字和邮箱；⌘ / Ctrl + 回车发送
  const box = float.getByRole("textbox", { name: "写评论" })
  await expect(page.getByRole("textbox", { name: "名字" })).toHaveCount(0)
  await box.fill(`好，${slug}`)
  await page.getByRole("textbox", { name: "名字" }).fill("测试员")
  const emailBox = page.getByRole("textbox", { name: "邮箱（不公开）" })
  await emailBox.fill("bad")
  await page.getByRole("button", { name: "发表评论" }).click()
  await expect(page.getByText("✕ 邮箱格式不对")).toBeVisible()
  await emailBox.fill("tester@example.com")
  await expect(page.getByText("✕ 邮箱格式不对")).toBeHidden()
  await box.press("ControlOrMeta+Enter")
  await expect(page.getByText(/评论发出去了|审核完就会出现/)).toBeVisible()
  // 记住身份，下次不再问
  await expect(page.getByText("以 测试员 的身份")).toBeVisible()
  await box.fill("再来一条")
  await expect(page.getByRole("textbox", { name: "名字" })).toHaveCount(0)

  // Esc 收起，焦点回到任务栏标签
  await box.press("Escape")
  await expect(float).toBeHidden()
  await expect(task).toBeFocused()
})

test("博客：回复时按 Esc 只取消回复，保留内容；再按 Esc 收起评论", async ({ page }) => {
  if (!write) return test.skip(true, "只读模式不审核评论")
  // 隔离环境关闭了后台任务，访客评论需要站长手动通过。
  await login(page, write)
  await page.goto(`${write.admin}/comments?status=all`)
  const row = page.getByRole("row").filter({ has: page.locator(`a[href*="/posts/${slug}#comment-"]`) })
  await expect(row).toBeVisible()
  const approve = row.getByRole("button", { name: "通过" })
  if (await approve.isVisible()) await approve.click()
  await expect(row.getByText("已通过", { exact: true })).toBeVisible()

  await page.goto(`${BLOG}/posts/${slug}`)
  const task = page.locator("#comments-task")
  await task.click()
  const float = page.getByRole("dialog", { name: /^评论：/ })
  await float.getByRole("button", { name: "回复 测试员" }).click()
  const reply = float.getByRole("textbox", { name: "回复 测试员" })
  await reply.fill("还没写完")
  await reply.press("Escape")
  await expect(task).toHaveAttribute("aria-expanded", "true")
  const box = float.getByRole("textbox", { name: "写评论" })
  await expect(box).toHaveValue("还没写完")
  await expect(box).toBeFocused()
  await box.press("Escape")
  await expect(float).toBeHidden()
  await expect(task).toBeFocused()
})

test("博客：打开归档不重建首页，请求未完成就能看到目标窗口", async ({ page }) => {
  const release = await holdRequest(page, "**/entries/index?*")
  await page.goto(BLOG)
  await expect(page.locator("time.clock")).toBeVisible()
  const home = page.locator("#hello")
  const posts = page.locator('.folders a[href="/posts"]')
  const close = home.getByRole("button", { name: "关闭「about.me」" })
  await close.press("Alt+Shift+ArrowLeft")
  const width = await home.evaluate((el) => el.style.width)
  expect(width).toMatch(/px$/)
  const opening = page.locator("#opening")
  try {
    await posts.click()
    await expect(posts).toHaveAttribute("aria-current", "page")
    expect(await home.evaluate((el) => el.style.width)).toBe(width)
    await expect(opening.getByRole("heading", { name: "文章" })).toBeVisible()
    await expect(home).toBeHidden()
    await expect(page.locator(".pathbar-last")).toHaveText(/文章/)
  } finally {
    release()
  }
  await expect(page.locator("#posts")).toBeVisible()
  await expect(opening).toHaveCount(0)
  await expect(page.locator(".pathbar-last")).toHaveText(/文章/)
})

test.describe("博客：触屏首页", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } })

  test("回首页时电车先停站，数据到达后名片不跳动", async ({ page }) => {
    await page.goto(`${BLOG}/posts`)
    await expect(page.locator("time.clock")).toBeAttached()
    const release = await holdRequest(page, "**/says")
    const hero = page.locator("#hello .hero")
    const posts = page.locator("#latest-posts")
    const barHeight = () =>
      page.locator("#hello .win-bar").evaluate((el) => el.getBoundingClientRect().height)
    let height: number
    try {
      await page.locator("#posts .win-back").click()
      await expect(posts).toHaveAttribute("aria-busy", "true")
      await expect(hero).toBeInViewport()
      await expect(hero).toHaveAttribute("data-pending", "true")
      height = await barHeight()
    } finally {
      release()
    }
    await expect(posts).toHaveAttribute("aria-busy", "false")
    await expect(hero).not.toHaveAttribute("data-pending")
    expect(await barHeight()).toBe(height)
  })
})

test("博客：窄屏直接进归档，恢复窗口后能接着用键盘", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 680 })
  await page.goto(BLOG)
  await expect(page.locator("time.clock")).toBeAttached()
  const close = page.getByRole("button", { name: "关闭「最近的文章」" })
  await close.click()
  await page.getByRole("button", { name: "恢复窗口「最近的文章」" }).click()
  await expect(close).toBeFocused()
  await page.getByRole("navigation", { name: "本页目录" }).getByRole("link", { name: "文章" }).click()
  await expect(page.locator("#posts")).toBeVisible()
  await expect(page.locator(".folder[aria-current=page]")).toHaveText("全部")
  await expect(page.getByRole("button", { name: "开始菜单" })).toBeInViewport()
})

test("博客：⌘K 搜索", async ({ page }) => {
  await page.goto(BLOG)
  await expect(page.locator("time.clock")).toBeVisible()
  await page.keyboard.press("ControlOrMeta+k")
  const dialog = page.getByRole("dialog")
  await expect(dialog).toBeVisible()
  const input = dialog.getByRole("combobox")
  await expect(input).toBeFocused()
  // 有结果或「没搜到」都算通过
  await page.keyboard.insertText("的")
  await expect(
    dialog
      .getByRole("option")
      .first()
      .or(dialog.getByText(/没搜到/)),
  ).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(dialog).toBeHidden()

  await page.getByRole("button", { name: "开始菜单" }).click()
  await page
    .locator(".start-menu")
    .getByRole("button", { name: /搜索/ })
    .click()
  await expect(page.locator(".start-menu")).toHaveCount(0)
  await expect(input).toBeFocused()
})

test("博客：归档不分页；文章标题栏 ‹ › 和方向键翻篇", async ({ page }) => {
  await page.goto(`${BLOG}/posts`)
  await expect(page.locator("time.clock")).toBeVisible()
  await expect(page.getByRole("navigation", { name: "翻页" })).toHaveCount(0)
  await expect(page.locator(".archive-year").first()).toHaveText(/^\d{4}/)
  const rows = page.locator(".archive-row")
  test.skip((await rows.count()) < 3, "文章太少")

  // 打开第二篇：标题栏有 ‹ ›，→ 去下一篇（归档里上面那一行）
  const newer = await rows.nth(0).getAttribute("href")
  const title = await rows.first().locator(".t").innerText()
  await rows.nth(1).click()
  await expect(page.locator("time.clock")).toBeVisible()
  await expect(page.getByRole("link", { name: /^上一篇文章：/ })).toBeVisible()
  await expect(page.getByRole("link", { name: /^下一篇文章：/ })).toHaveAttribute("href", newer!)
  const release = await holdRequest(page, "**/entries/slug/*")
  try {
    await page.keyboard.press("ArrowRight")
    await expect(page.locator("#opening-title")).toHaveText(title)
    await expect(page.locator("#comments-task")).toBeHidden()
  } finally {
    release()
  }
  await expect(page).toHaveURL(new RegExp(`${newer}$`))
  await expect(page.locator("#opening")).toHaveCount(0)
  await expect(page.locator("#article-title")).toHaveText(title)
  await expect(page.locator("#comments-task")).toBeVisible()
})

test("博客：直达 404 不重建页面，也不再提示加载", async ({ page }) => {
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  const res = await page.goto(`${BLOG}/posts/does-not-exist-${Date.now()}`)
  expect(res?.status()).toBe(404)
  await expect(page.getByRole("heading", { name: "这页走丢了" })).toBeVisible()
  await expect(page.getByRole("link", { name: "回首页" })).toBeVisible()
  await expect(page.locator("time.clock")).toBeVisible()
  await expect(page.locator(".screen > [role=status]")).toBeEmpty()
  expect(errors).toEqual([])
})

test("SEO：订阅源、站点地图、OG 图", async ({ request }) => {
  for (const [path, type] of [
    ["/feed.xml", "rss"],
    ["/atom.xml", "atom"],
    ["/sitemap.xml", "xml"],
    write ? [`/og/post/${slug}`, "image/png"] : ["/robots.txt", "text/plain"],
  ] as const) {
    const r = await request.get(BLOG + path)
    expect(r.ok(), path).toBe(true)
    expect(r.headers()["content-type"]).toContain(type)
  }
})
