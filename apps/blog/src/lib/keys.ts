import { useLayoutEffect, useRef } from "react"
import { useMatches, useNavigate } from "@tanstack/react-router"

// 地址栏在加载开始时就会变化，桌面应跟随当前实际显示的路由。
export function usePagePath() {
  return useMatches({ select: (matches) => matches.at(-1)?.pathname ?? "/" })
}

// 换页方向：导航前 markDirection，新页面挂载时 takeDirection 读出，用于入场动画
export type Direction = "forward" | "back"
let pending: { dir: Direction; at: number } | null = null

export function markDirection(dir: Direction) {
  pending = { dir, at: performance.now() }
}
/** 1 秒内标过的方向，否则 null */
export function takeDirection(): Direction | null {
  return pending && performance.now() - pending.at < 1000 ? pending.dir : null
}

type Target = { to: string; search?: Record<string, string>; title?: string } | null

/** ← → 翻页，Esc 回上一级；在代码框内保留方向键横向滚动。 */
export function useArrowNav(prev: Target, next: Target, up: Target = null) {
  const navigate = useNavigate()
  // Suspense 隐藏旧页面时也要解绑按键，否则 Esc 会先命中旧的上级。
  const targets = useRef({ prev, next, up })
  useLayoutEffect(() => {
    targets.current = { prev, next, up }
  })
  useLayoutEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return
      if (
        e.target instanceof Element &&
        (e.target.closest("input, textarea, select, [contenteditable], [role=dialog]") ||
          (e.key !== "Escape" && e.target.closest("pre")))
      )
        return
      const { prev, next, up } = targets.current
      const dir: Direction | null =
        e.key === "ArrowLeft" || e.key === "Escape" ? "back" : e.key === "ArrowRight" ? "forward" : null
      const to = e.key === "Escape" ? up : dir === "back" ? prev : dir === "forward" ? next : null
      if (!dir || !to) return
      e.preventDefault()
      markDirection(dir)
      void navigate({ ...to, state: { pageTitle: to.title } })
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [navigate])
}
