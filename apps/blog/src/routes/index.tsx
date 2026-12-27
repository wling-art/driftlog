import { useState } from "react"
import { Link, createFileRoute } from "@tanstack/react-router"
import { useSuspenseQuery } from "@tanstack/react-query"
import { Window } from "@/components/boring"
import { Hero } from "@/components/hero"
import {
  BookOpen,
  ChevronRight,
  FolderCode,
  List,
  MessagesSquare,
  NotebookPen,
  Radio,
  Rss,
  UserRound,
  UsersRound,
} from "lucide-react"
import { Empty, EntryList, SiteShell } from "@/components/site"
import { entriesQuery, saysQuery, useSite, type EntryCard } from "@/lib/api"
import { site, siteOf, typeLabel } from "@/lib/site"

export const Route = createFileRoute("/")({
  loader: async ({ context }) => {
    await Promise.all([
      context.queryClient.ensureQueryData(entriesQuery("post")),
      context.queryClient.ensureQueryData(entriesQuery("note")),
      context.queryClient.ensureQueryData(saysQuery()),
    ])
    // 服务端和水合时按同一个 UTC 日期选一言。
    return { day: Math.floor(Date.now() / 86_400_000) }
  },
  head: ({ matches }) => {
    const s = siteOf(matches)
    return {
      meta: [
        { title: s.description ? `${s.title} · ${s.description}` : s.title },
        {
          "script:ld+json": {
            "@context": "https://schema.org",
            "@type": "Blog",
            name: s.title,
            description: s.description,
            url: site.url,
          },
        },
      ],
    }
  },
  component: Home,
})

function Home() {
  const info = useSite()
  const { data: posts } = useSuspenseQuery(entriesQuery("post"))
  const { data: notes } = useSuspenseQuery(entriesQuery("note"))
  const { data: says } = useSuspenseQuery(saysQuery())
  const { day } = Route.useLoaderData()
  const say = says.length ? (says[day % says.length] ?? null) : null

  return (
    <SiteShell
      banner={<Hero info={info} say={say} />}
      aside={<Recent type="note" {...notes} />}
      folders={
        <>
          <Link to="/posts" className="folder">
            <BookOpen aria-hidden="true" />
            <span>文章</span>
          </Link>
          <Link to="/notes" className="folder">
            <NotebookPen aria-hidden="true" />
            <span>手记</span>
          </Link>
          <Link to="/thinking" className="folder">
            <Radio aria-hidden="true" />
            <span>动态</span>
          </Link>
          <Link to="/projects" className="folder">
            <FolderCode aria-hidden="true" />
            <span>项目</span>
          </Link>
          <Link to="/friends" className="folder">
            <UsersRound aria-hidden="true" />
            <span>友链</span>
          </Link>
          <Link to="/$slug" params={{ slug: "about" }} className="folder">
            <UserRound aria-hidden="true" />
            <span>关于</span>
          </Link>
          <Link to="/$slug" params={{ slug: "message" }} className="folder">
            <MessagesSquare aria-hidden="true" />
            <span>留言板</span>
          </Link>
          <a href="/feed.xml" className="folder" title="RSS 订阅地址">
            <Rss aria-hidden="true" />
            <span>订阅</span>
          </a>
        </>
      }
    >
      <Recent type="post" {...posts} />
    </SiteShell>
  )
}

function Recent({ type, items, total }: { type: "post" | "note"; items: EntryCard[]; total: number }) {
  const [compact, setCompact] = useState(false)
  const post = type === "post"
  const label = typeLabel[type]
  const to = post ? "/posts" : "/notes"
  return (
    <Window
      id={post ? "latest-posts" : "latest-notes"}
      className="recent-win"
      data-compact={compact || undefined}
      name={to.slice(1) + "/"}
      title={`最近的${label}`}
      controls={
        <>
          {items.length > 0 && (
            <button
              type="button"
              className="win-btn list-toggle"
              aria-pressed={compact}
              aria-label={`${label}只看标题`}
              title={compact ? "显示摘要" : "只看标题"}
              onClick={() => setCompact(!compact)}
            >
              <List aria-hidden="true" />
            </button>
          )}
          <Link to={to} className="see-all">
            全部{label} ({total})<ChevronRight aria-hidden="true" />
          </Link>
        </>
      }
    >
      {items.length ? <EntryList items={items.slice(0, post ? 6 : 5)} /> : <Empty>还没有{label}。</Empty>}
    </Window>
  )
}
