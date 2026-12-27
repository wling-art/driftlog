import { useLayoutEffect, useRef, useState } from "react"
import { Popover } from "radix-ui"
import { List } from "lucide-react"

/*
 * 文章目录：宽屏放在左边一列（TocPanel），窄屏是标题栏按钮弹出（TocButton）。
 * 视野条：正文每一节按比例映射到目录对应项，当前可见的正文范围显示为轨道上的一段；滚动时直接改 DOM。
 */

const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches

/** 滚动容器：宽屏是文章窗口内容区，窄屏是整页 */
function scrollerOf(): HTMLElement {
  const body = document.querySelector<HTMLElement>("#article .win-body")
  if (body && getComputedStyle(body).overflowY === "auto") return body
  const root = document.scrollingElement
  return root instanceof HTMLElement ? root : document.documentElement
}

let gliding: (() => void) | null = null
/** 只有滚动完成才更新锚点并将键盘焦点交给标题。 */
function glideTo(el: HTMLElement) {
  gliding?.()
  if (el.closest("[inert]")) return
  const box = scrollerOf()
  const page = box === document.scrollingElement
  const gap = page
    ? parseFloat(getComputedStyle(box).scrollPaddingTop) + parseFloat(getComputedStyle(el).scrollMarginTop)
    : 16
  const done = () => {
    history.replaceState(history.state, "", `#${el.id}`)
    if (!el.hasAttribute("tabindex")) {
      el.tabIndex = -1
      el.addEventListener("blur", () => el.removeAttribute("tabindex"), { once: true })
    }
    el.focus({ preventScroll: true })
  }
  // 每帧重新计算目标位置
  const target = () => {
    const top = page ? 0 : box.getBoundingClientRect().top
    const to = box.scrollTop + el.getBoundingClientRect().top - top - gap
    return Math.max(0, Math.min(to, box.scrollHeight - box.clientHeight))
  }
  const from = box.scrollTop
  const d0 = target() - from
  if (reduced() || Math.abs(d0) < 2) {
    box.scrollTop = target()
    return done()
  }
  const duration = Math.min(720, 280 + Math.sqrt(Math.abs(d0)) * 9)
  const start = performance.now()
  let frame = 0
  // 最小加加速度曲线，同 --ease-move
  const ease = (t: number) => t * t * t * (10 - 15 * t + 6 * t * t)
  // 滚动期间关闭滚动锚定
  const anchor = box.style.overflowAnchor
  box.style.overflowAnchor = "none"
  const controller = new AbortController()
  const stop = () => {
    cancelAnimationFrame(frame)
    controller.abort()
    box.style.overflowAnchor = anchor
    gliding = null
  }
  const step = (now: number) => {
    if (!el.isConnected || el.closest("[inert]")) return stop()
    const t = Math.min(1, (now - start) / duration)
    box.scrollTop = from + (target() - from) * ease(t)
    if (t < 1) frame = requestAnimationFrame(step)
    else {
      stop()
      done()
    }
  }
  for (const type of ["wheel", "touchstart", "pointerdown", "keydown", "popstate", "hashchange"]) {
    addEventListener(type, stop, { capture: true, passive: true, signal: controller.signal })
  }
  gliding = stop
  frame = requestAnimationFrame(step)
}

export type TocItem = { depth: number; id: string; text: string }

/** 每帧更新视野条和可见节；返回当前节 id（用于 aria-current），只在换节时重渲染 */
function useViewportBand(items: TocItem[], wrap: React.RefObject<HTMLDivElement | null>) {
  const [current, setCurrent] = useState<string | null>(null)
  useLayoutEffect(() => {
    const track = wrap.current
    const first = items[0]
    if (!track || !first) return
    const bar = document.querySelector("#article > .win-bar")
    const prose = document.querySelector("#article .prose")
    let box: HTMLElement
    let target: HTMLElement | Window | undefined
    let frame = 0
    let last: string | null = null
    const measure = () => {
      frame = 0
      if (!target) return
      const page = box === document.scrollingElement
      const boxTop = page ? (bar?.getBoundingClientRect().bottom ?? 0) : box.getBoundingClientRect().top
      const viewH = page ? innerHeight - boxTop : box.clientHeight
      const toContent = (el: Element) => el.getBoundingClientRect().top - boxTop + box.scrollTop
      const heads = items.map((it) => {
        const el = document.getElementById(it.id)
        return el ? toContent(el) : NaN
      })
      const end = prose ? prose.getBoundingClientRect().bottom - boxTop + box.scrollTop : box.scrollHeight
      const lis = [...track.querySelectorAll<HTMLElement>(".toc-list > li")]
      const tops = lis.map((li) => li.offsetTop)
      const lastLi = lis.at(-1)
      const tEnd = lastLi ? lastLi.offsetTop + lastLi.offsetHeight : 0
      // 正文纵坐标按所在节的比例映射到目录纵坐标
      const map = (y: number) => {
        if (!(y > (heads[0] ?? NaN))) return tops[0] ?? 0
        for (const [i, head] of heads.entries()) {
          const next = heads[i + 1] ?? end
          if (y < next || i === heads.length - 1) {
            const top = tops[i] ?? tEnd
            const r = Math.min(1, Math.max(0, (y - head) / Math.max(1, next - head)))
            return top + ((tops[i + 1] ?? tEnd) - top) * r
          }
        }
        return tEnd
      }
      const vTop = box.scrollTop
      const vBottom = vTop + viewH
      const bandTop = map(vTop)
      const bandBottom = Math.max(bandTop + 6, map(vBottom))
      track.style.setProperty("--band-top", `${bandTop}px`)
      track.style.setProperty("--band-h", `${bandBottom - bandTop}px`)
      // 标记可见的节
      let now = first.id
      lis.forEach((li, i) => {
        const item = items[i]
        const from = heads[i] ?? NaN
        const to = heads[i + 1] ?? end
        const seen = to > vTop && from < vBottom
        li.toggleAttribute("data-seen", seen)
        if (item && from <= vTop + viewH * 0.3) now = item.id
      })
      if (now !== last) {
        last = now
        setCurrent(now)
        // 把当前项滚进目录自身的可视区
        const pane = track.closest<HTMLElement>(".toc-panel, .toc-pop")
        const li = lis[items.findIndex((it) => it.id === now)]
        if (pane && li && pane.scrollHeight > pane.clientHeight) {
          const r = li.getBoundingClientRect()
          const p = pane.getBoundingClientRect()
          if (r.top < p.top + 32) pane.scrollTop -= p.top + 32 - r.top
          else if (r.bottom > p.bottom - 32) pane.scrollTop += r.bottom - (p.bottom - 32)
        }
      }
    }
    const onScroll = () => (frame ||= requestAnimationFrame(measure))
    const onLayout = () => {
      box = scrollerOf()
      const next = track.offsetWidth ? (box === document.scrollingElement ? window : box) : undefined
      if (target !== next) {
        target?.removeEventListener("scroll", onScroll)
        target = next
        target?.addEventListener("scroll", onScroll, { passive: true })
      }
      if (target) onScroll()
    }
    onLayout()
    addEventListener("resize", onLayout)
    const ro = new ResizeObserver(onLayout)
    ro.observe(track)
    if (prose) ro.observe(prose)
    return () => {
      target?.removeEventListener("scroll", onScroll)
      removeEventListener("resize", onLayout)
      ro.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [items, wrap])
  return current
}

function TocList({ items, onPick }: { items: TocItem[]; onPick?: () => void }) {
  const wrap = useRef<HTMLDivElement>(null)
  const current = useViewportBand(items, wrap)
  const min = Math.min(...items.map((i) => i.depth))
  return (
    <div ref={wrap} className="toc-track">
      <span className="toc-read" aria-hidden="true" />
      <span className="toc-band" aria-hidden="true" />
      <ol className="toc-list">
        {items.map((it) => (
          <li key={it.id} style={{ "--level": it.depth - min }}>
            <a
              href={`#${it.id}`}
              aria-current={current === it.id ? "location" : undefined}
              onClick={(e) => {
                e.preventDefault()
                const el = document.getElementById(it.id)
                if (!el) return
                onPick?.()
                glideTo(el)
              }}
            >
              {it.text}
            </a>
          </li>
        ))}
      </ol>
    </div>
  )
}

/** 宽屏左边一列的目录 */
export function TocPanel({ items }: { items: TocItem[] }) {
  return (
    <nav className="toc-panel" aria-label="文章目录">
      <p className="toc-heading">目录</p>
      <TocList items={items} />
    </nav>
  )
}

/** 标题栏上的目录按钮（窄屏显示） */
export function TocButton({ items }: { items: TocItem[] }) {
  const [open, setOpen] = useState(false)
  const picked = useRef(false)
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger className="win-btn toc-button" aria-label="文章目录" title="目录">
        <List aria-hidden="true" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          side="bottom"
          align="end"
          sideOffset={6}
          collisionPadding={8}
          className="toc-pop"
          onCloseAutoFocus={(event) => {
            if (!picked.current) return
            event.preventDefault()
            picked.current = false
          }}
        >
          <p className="toc-heading">目录</p>
          <TocList
            items={items}
            onPick={() => {
              picked.current = true
              setOpen(false)
            }}
          />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}
