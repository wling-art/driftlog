import { useLayoutEffect, useState, type ReactNode } from "react"
import { createPortal } from "react-dom"
import { Link, useLocation, useMatches, useRouter } from "@tanstack/react-router"
import { messageOf } from "@driftlog/client"
import {
  DesktopArea,
  DesktopProvider,
  Folders,
  Taskbar,
  TaskbarButton,
  Window,
  Windows,
  useDesktop,
  useScrollKeys,
} from "@/components/boring"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { useUI, type Crumb } from "@/lib/store"
import { CommentsFloat, CommentsTaskItem } from "@/features/comments/comments-dock"
import { AccountDialog } from "@/components/account"
import { StartMenu } from "@/components/start-menu"
import { OnlineCount } from "@/components/online"
import { ChevronLeft, Search } from "lucide-react"
import { markDirection, takeDirection, useArrowNav, usePagePath } from "@/lib/keys"
import { entryPath, formatDate, useHydrated } from "@/lib/site"
import type { EntryCard } from "@/lib/api"

const sectionName: Record<string, string> = {
  posts: "文章",
  notes: "手记",
  thinking: "动态",
  projects: "项目",
  says: "一言",
  friends: "友链",
  about: "关于",
  message: "留言板",
}

/** 按地址推断路径：/notes → 手记，/posts/x → 文章 / x */
function guessCrumbs(pathname: string, title?: string): Crumb[] {
  const [, first, second] = pathname.split("/")
  if (!first) return [{ label: "首页" }]
  const section = Object.hasOwn(sectionName, first) && sectionName[first]
  if (!section) return [{ label: title ?? decodeURIComponent(first) }]
  const child = title ?? (second && decodeURIComponent(second))
  return child && (first === "posts" || first === "notes")
    ? [{ label: section, to: `/${first}` }, { label: child }]
    : [{ label: title ?? section }]
}

/** 任务栏上的地址栏：⌂ › 手记 › 专栏 › 标题，中间各段可点 */
function PathBar() {
  const pathname = usePagePath()
  const given = useUI((s) => s.crumbs)
  const crumbs = given ?? guessCrumbs(pathname)
  const last = crumbs.length - 1
  return (
    <nav aria-label="你在这里" className="pathbar">
      <ol>
        <li>
          <Link to="/" className="pathbar-seg pathbar-home" aria-label="首页" title="首页" />
        </li>
        {crumbs.map((c, i) => (
          <li key={i} className={i < last ? "pathbar-mid" : "pathbar-last"}>
            <span className="pathbar-sep" aria-hidden="true">
              ›
            </span>
            {i < last && c.to ? (
              <Link
                to={c.to}
                search={c.search ?? {}}
                className="pathbar-seg"
                onClick={() => markDirection("back")}
              >
                {c.label}
              </Link>
            ) : (
              <span className="pathbar-seg" aria-current={i === last ? "page" : undefined} title={c.label}>
                {c.label}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  )
}

/** 站点外壳：桌面、评论浮窗、账号弹窗、任务栏。在根布局里渲染一次，页面内容是 children */
export function AppShell({ children }: { children: ReactNode }) {
  useScrollKeys()
  const setSearchOpen = useUI((s) => s.setSearchOpen)
  // 直达 404 时根路由已经显示错误页，水合后的叶路由仍可能标记为 pending。
  const page = useMatches({ select: (matches) => (matches[0]?.error ? undefined : matches.at(-1)) })
  const id = page?.id
  const pending = page?.status === "pending"
  const [previewId, setPreviewId] = useState<string>()
  // 记住已经入场的窗口，直到切换路由，避免填入正文时再播一次。
  if (pending && previewId !== id) setPreviewId(id)
  if (!pending && previewId && previewId !== id) setPreviewId(undefined)
  return (
    <div data-slot="desktop" className="screen" data-entered={!pending && previewId ? "" : undefined}>
      <span className="sr-only" role="status">
        {pending ? "正在打开页面" : ""}
      </span>
      {children}
      <CommentsFloat />
      <AccountDialog />
      <Taskbar
        items={[]}
        start={
          <>
            <StartMenu />
            <PathBar />
          </>
        }
        themeToggle={false}
      >
        {/* 本页关掉的窗口，由 ClosedTasks 传送进来 */}
        <span id="tb-closed" className="tb-closed" />
        <CommentsTaskItem />
        <OnlineCount />
        <TaskbarButton onClick={() => setSearchOpen(true)} aria-keyshortcuts="Meta+K Control+K">
          <Search size={14} aria-hidden="true" /> 搜索 <kbd className="only-fine font-mono">⌘K</kbd>
        </TaskbarButton>
      </Taskbar>
    </div>
  )
}

/**
 * 每页的桌面区域：左边图标列（或目录）+ 窗口列。banner 跨两栏，children 是主内容，aside 是右栏窗口。
 * 按地址做 key，换页时重新挂载
 */
export function SiteShell({
  folders,
  toc,
  scene,
  banner,
  aside,
  crumbs,
  children,
}: {
  folders?: ReactNode
  /** 左栏传 null 时只预留目录位置，避免正文到达后横移。 */
  toc?: ReactNode
  scene?: "read" | "show"
  banner?: ReactNode
  aside?: ReactNode
  /** 任务栏路径；不给就按地址推断 */
  crumbs?: Crumb[]
  children: ReactNode
}) {
  const pathname = usePagePath()
  const setCrumbs = useUI((s) => s.setCrumbs)
  const crumbKey = JSON.stringify(crumbs ?? null)
  useLayoutEffect(() => {
    const parsed: Crumb[] | null = JSON.parse(crumbKey)
    setCrumbs(parsed)
    return () => setCrumbs(null)
  }, [crumbKey, setCrumbs])
  return (
    <DesktopProvider key={pathname}>
      <DesktopArea data-scene={scene} className={toc !== undefined ? "has-toc" : undefined}>
        {toc !== undefined ? toc : <Folders>{folders}</Folders>}
        <PageWindows banner={banner} aside={aside}>
          {children}
        </PageWindows>
      </DesktopArea>
      <ClosedTasks />
    </DesktopProvider>
  )
}

/** 窗口列；挂载时读一次换页方向，给入场动画用 */
function PageWindows({
  banner,
  aside,
  children,
}: {
  banner?: ReactNode
  aside?: ReactNode
  children: ReactNode
}) {
  const [dir] = useState(takeDirection)
  return (
    <Windows
      className={aside ? "has-aside" : undefined}
      data-banner={banner ? "" : undefined}
      data-enter={dir ?? undefined}
    >
      {banner}
      <main className="wins-main">{children}</main>
      {aside && (
        <aside className="wins-aside" aria-label="相关">
          {aside}
        </aside>
      )}
    </Windows>
  )
}

/** 文章 / 手记列表，整行是链接 */
export function EntryList({ items }: { items: EntryCard[] }) {
  return (
    <ul className="entry-list">
      {items.map((e) => {
        const date = formatDate(e.publishedAt ?? e.createdAt)
        const group = e.type === "note" ? e.topic?.name : e.category?.name
        return (
          <li key={e.id}>
            <Link to={entryPath(e.type, e.slug)} state={{ pageTitle: e.title }} className="entry-row">
              <span className="t">
                {e.pinned && <span className="pixel-1 mr-2">[置顶]</span>}
                {e.title}
              </span>
              <time dateTime={date}>{date}</time>
              {(e.summary || e.excerpt) && (
                <span className="entry-excerpt muted">
                  {group && <span className="entry-group">{group}</span>}
                  {e.summary ?? e.excerpt}
                </span>
              )}
            </Link>
          </li>
        )
      })}
    </ul>
  )
}

type ArchiveItem = {
  slug: string
  title: string
  publishedAt: string | Date | null
  mood?: string | null
  weather?: string | null
  topic?: string | null
}

/** 归档：按年份分组，不分页；手记显示为时间线 */
export function Archive({ items, type }: { items: ArchiveItem[]; type: "post" | "note" }) {
  const years = new Map<string, { item: ArchiveItem; date: string }[]>()
  for (const item of items) {
    const date = formatDate(item.publishedAt)
    const year = date.slice(0, 4) || "未标注日期"
    const row = { item, date }
    const list = years.get(year)
    if (list) list.push(row)
    else years.set(year, [row])
  }
  return (
    <div className="archive" data-timeline={type === "note" || undefined}>
      {years.size > 1 && (
        <nav className="archive-jump" aria-label="跳到年份">
          {[...years.keys()].map((year) => (
            <a key={year} href={`#y-${year}`}>
              {year}
            </a>
          ))}
        </nav>
      )}
      {[...years].map(([year, list]) => (
        <section key={year} aria-labelledby={`y-${year}`}>
          <h3 id={`y-${year}`} tabIndex={years.size > 1 ? -1 : undefined} className="archive-year">
            {year}
            <span className="muted"> · {list.length} 篇</span>
          </h3>
          <ul className="archive-list">
            {list.map(({ item: it, date }) => (
              <li key={it.slug}>
                <Link to={entryPath(type, it.slug)} state={{ pageTitle: it.title }} className="archive-row">
                  <time dateTime={date}>{date.slice(5)}</time>
                  <span className="t">{it.title}</span>
                  {type === "note" && (it.topic || it.mood || it.weather) && (
                    <span className="m">{[it.topic, it.mood, it.weather].filter(Boolean).join(" · ")}</span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}

export function PendingPage() {
  const { pathname, state } = useLocation()
  const params = useMatches({ select: (matches) => matches.at(-1)?.params })
  const slug = params && "slug" in params ? params.slug : undefined
  const crumbs = guessCrumbs(pathname, state.pageTitle)
  const parent = crumbs.at(-2)
  const file = pathname === "/thinking" ? "thinking.log" : pathname === "/says" ? "says.txt" : undefined
  const name = slug ? `${slug}.md` : (file ?? `${pathname.slice(1)}/`)
  const read = slug || file || pathname === "/notes"
  return (
    <SiteShell scene={read ? "read" : undefined} crumbs={crumbs} toc={slug ? null : undefined}>
      <Window
        id="opening"
        name={name}
        title={crumbs.at(-1)?.label}
        lead={pathname !== "/" && <BackLink to={parent?.to ?? "/"} label={parent?.label ?? "首页"} />}
        closable={false}
        rule="// 正在打开…"
      >
        <div aria-busy="true" aria-hidden="true" inert className="grid gap-(--space-4)">
          <Skeleton className="h-3 w-11/12" />
          <Skeleton className="h-3" />
          <Skeleton className="h-3 w-3/4" />
          <Skeleton className="h-3 w-1/2" />
        </div>
      </Window>
    </SiteShell>
  )
}

export function NotFound() {
  const setSearchOpen = useUI((s) => s.setSearchOpen)
  return (
    <SiteShell>
      <Window id="lost" name="404.txt" title="这页走丢了" rule="// 链接可能写错了，或者这篇已经删了">
        <div className="flex flex-wrap gap-(--space-3)">
          <Button variant="primary" asChild>
            <Link to="/">回首页</Link>
          </Button>
          <Button onClick={() => setSearchOpen(true)}>搜一下</Button>
        </div>
      </Window>
    </SiteShell>
  )
}

// 根路由的 /site 也可能失败，错误页不能挂载读取站点设置的开始菜单和账号弹窗。
export function ErrorWindow({ error }: { error: unknown }) {
  const router = useRouter()
  useScrollKeys()
  return (
    <div data-slot="desktop" className="screen">
      <SiteShell>
        <Window id="error" name="error.log" title="服务器摆烂了" rule="// 不是你的问题。再试一次，多半就好了">
          <p className="muted mb-(--space-4) font-mono text-(length:--text-sm)">{messageOf(error)}</p>
          <Button variant="primary" onClick={() => void router.invalidate()}>
            重试
          </Button>
        </Window>
      </SiteShell>
      <Taskbar items={[{ href: "/", label: "首页" }]}>
        <span id="tb-closed" className="tb-closed" />
      </Taskbar>
    </div>
  )
}

/** 空列表提示 */
export function Empty({ children }: { children: ReactNode }) {
  return <p className="muted py-(--space-4)">{children}</p>
}

/** 标题栏左边的「‹ 上一级」链接，同时绑定 Esc */
export function BackLink({
  to,
  search,
  label,
}: {
  to: string
  search?: Record<string, string>
  label: string
}) {
  useArrowNav(null, null, { to, search: search ?? {} })
  return (
    <Link
      to={to}
      search={search ?? {}}
      onClick={() => markDirection("back")}
      className="win-back"
      aria-label={`回到${label}（Esc）`}
      title="回到上一级（Esc）"
    >
      <ChevronLeft aria-hidden="true" />
      {label}
    </Link>
  )
}

/** 分类 / 专栏简介卡片：一句话介绍 + 第一段，其余段落收进「继续读」 */
export function FolderIntro({ lead, body }: { lead?: string; body?: string }) {
  const paras = (body ?? "")
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean)
  if (!lead && !paras.length) return null
  const [first, ...rest] = paras
  return (
    <section className="folder-intro" aria-label="简介">
      <span className="folder-intro-icon" aria-hidden="true" />
      <div className="folder-intro-text">
        {lead && <p className="folder-intro-lead">{lead}</p>}
        {first && <p>{first}</p>}
        {rest.length > 0 && (
          <details>
            <summary>继续读</summary>
            {rest.map((p, i) => (
              <p key={i}>{p}</p>
            ))}
          </details>
        )}
      </div>
    </section>
  )
}

/** 本页关掉的窗口：portal 到任务栏的 #tb-closed，点击恢复 */
function ClosedTasks() {
  const desk = useDesktop()
  const hydrated = useHydrated()
  const slot = hydrated ? document.getElementById("tb-closed") : null
  if (!slot || !desk?.hidden.size) return null
  return createPortal(
    [...desk.hidden].map((id) => (
      <TaskbarButton
        key={id}
        className="tb-restore"
        onClick={() => desk.open(id)}
        title={`恢复「${desk.titleOf(id)}」`}
        aria-label={`恢复窗口「${desk.titleOf(id)}」`}
      >
        {desk.titleOf(id)}
      </TaskbarButton>
    )),
    slot,
  )
}
