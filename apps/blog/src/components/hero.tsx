import type { ReactNode } from "react"
import { Link } from "@tanstack/react-router"
import { ChevronRight, Mail, MessageCircleMore, TrainFront } from "lucide-react"
import { BrandIcon } from "@/components/brand-icons"
import { unwrap } from "@driftlog/client"
import { Window } from "@/components/boring"
import { LikeButton } from "@/components/like-button"
import { Skeleton } from "@/components/ui/skeleton"
import { api, type SiteSettings } from "@/lib/api"
import { graphemes } from "@/lib/site"

// 社交账号：名字、图标、链接
const socials: Record<string, { label: string; icon: ReactNode; href: (v: string) => string }> = {
  github: { label: "GitHub", icon: <BrandIcon name="github" />, href: (v) => `https://github.com/${v}` },
  twitter: { label: "X", icon: <BrandIcon name="x" />, href: (v) => `https://x.com/${v}` },
  telegram: { label: "Telegram", icon: <BrandIcon name="telegram" />, href: (v) => `https://t.me/${v}` },
  bilibili: {
    label: "哔哩哔哩",
    icon: <BrandIcon name="bilibili" />,
    href: (v) => `https://space.bilibili.com/${v}`,
  },
  email: { label: "邮件", icon: <Mail aria-hidden="true" />, href: (v) => `mailto:${v}` },
}

export type Say = { text: string; author: string | null; source: string | null } | null

/** 首页头部：头像、问候、站名、介绍、社交账号和一言 */
export function Hero({ info, say, pending = false }: { info: SiteSettings; say: Say; pending?: boolean }) {
  const greeting = `你好，我是 ${info.owner.name}`
  const intro = info.owner.introduce
    .split(/[｜|]/)
    .map((t) => t.trim())
    .filter((t) => t && t !== info.owner.name)
    .join(" · ")

  return (
    <Window id="hello" name="about.me" className="hero-win win-fixed" closable={!pending}>
      <div className="hero" data-pending={pending || undefined}>
        <span className="hero-city" aria-hidden="true" />
        {info.owner.avatar && (
          <Link
            className="hero-avatar"
            to="/$slug"
            params={{ slug: "about" }}
            aria-label={`关于 ${info.owner.name}`}
          >
            <img src={info.owner.avatar} alt={`${info.owner.name} 的头像`} width={120} height={120} />
          </Link>
        )}
        <div className="hero-text">
          {/* 逐字动画；读屏读 aria-label 整句 */}
          <h1 className="hero-title" aria-label={greeting}>
            {graphemes(greeting).map((ch, i) => (
              <span key={i} aria-hidden="true" style={{ "--i": i }}>
                {ch}
              </span>
            ))}
          </h1>
          <p className="hero-sub">
            {info.title}
            {info.description && <span className="muted"> · {info.description}</span>}
          </p>
        </div>
        {intro && <p className="hero-intro">{intro}</p>}
        <ul className="hero-links" aria-label="在别处找到我">
          {Object.entries(info.owner.socials).map(([k, v]) => {
            const s = socials[k]
            if (!v || !s || !Object.hasOwn(socials, k)) return null
            return (
              <li key={k}>
                <a
                  href={s.href(v)}
                  target={k === "email" ? undefined : "_blank"}
                  rel="noopener me"
                  className="icon-link"
                  aria-label={s.label}
                  title={k === "email" ? v : s.label}
                >
                  {s.icon}
                </a>
              </li>
            )
          })}
          <li>
            {pending ? (
              <Skeleton className="h-(--control-h) w-20 animate-none" />
            ) : (
              <LikeButton
                likes={info.likes}
                like={() => unwrap(api.site.like.post())}
                liked={() => unwrap(api.site.like.get())}
                className="hero-like"
              />
            )}
          </li>
        </ul>
      </div>
      {pending ? (
        <div className="hero-say">
          <TrainFront size={16} aria-hidden="true" />
          正在载入文章和手记…
        </div>
      ) : (
        say && (
          <Link className="hero-say" to="/says" title={say.text}>
            <MessageCircleMore size={16} aria-hidden="true" />
            <span className="say-line">{say.text.replace(/\s*\n\s*/g, " / ")}</span>
            {say.author && <span className="say-by">—— {say.author}</span>}
            <span className="say-more">
              更多一言
              <ChevronRight size={14} aria-hidden="true" />
            </span>
          </Link>
        )
      )}
    </Window>
  )
}
