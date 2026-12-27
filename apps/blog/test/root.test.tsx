import { expect, mock, spyOn, test } from "bun:test"
import { renderToString } from "react-dom/server"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/react-router"
import { mockApi } from "./mock-api"

const getSite = mock(() =>
  Response.json({
    title: "站名",
    description: "描述",
    keywords: [],
    owner: { name: "作者", introduce: "", socials: {} },
    likes: 0,
  }),
)

mockApi(({ pathname }) => {
  if (pathname === "/site") return getSite()
  if (pathname === "/entries") return Response.json({ items: [], total: 0 })
  if (pathname === "/says") return Response.json([{ text: "第一条一言" }, { text: "第二条一言" }])
  return Response.json("不存在", { status: 404 })
})

await mock.module("@/styles/app.css?url", () => ({ default: "/app.css" }))
const { routeTree } = await import("../src/routeTree.gen")

function setup(path: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const router = createRouter({
    routeTree,
    context: { queryClient },
    history: createMemoryHistory({ initialEntries: [path] }),
  })
  const render = () =>
    renderToString(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    )
  return { router, render }
}

test("站点设置失败仍能渲染重试窗口，重载成功后恢复开始菜单", async () => {
  getSite.mockClear()
  getSite.mockReturnValueOnce(Response.json("站点暂不可用", { status: 503 }))
  const { router, render } = setup("/")
  await router.load()
  const error = render()
  expect(error).toContain("重试")
  expect(error).toContain('data-slot="taskbar"')
  expect(error).not.toContain("开始菜单")
  expect(getSite).toHaveBeenCalledTimes(1)

  await router.invalidate()
  const recovered = render()
  expect(recovered).toContain("最近的文章")
  expect(recovered).toContain("开始菜单")
  expect(getSite).toHaveBeenCalledTimes(2)
})

test("正常 404 保留完整任务栏和搜索", async () => {
  const { router, render } = setup("/posts/gone")
  await router.load()
  const html = render()
  expect(html).toContain("这页走丢了")
  expect(html).toContain("搜一下")
  expect(html).toContain("开始菜单")
  expect(html.match(/data-slot="taskbar"/g)).toHaveLength(1)
})

test("加载与渲染跨过 UTC 零点时，一言仍按加载日选择", async () => {
  const now = spyOn(Date, "now").mockReturnValue(86_400_000 - 1)
  try {
    const { router, render } = setup("/")
    await router.load()
    now.mockReturnValue(86_400_000)
    expect(render()).toContain("第一条一言")
  } finally {
    now.mockRestore()
  }
})
