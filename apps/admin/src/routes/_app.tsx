import { Link, Outlet, createFileRoute, redirect, useNavigate } from "@tanstack/react-router"
import { useQuery, useSuspenseQuery } from "@tanstack/react-query"
import { entryTypeLabel } from "@driftlog/client"
import {
  ExternalLink,
  FileText,
  FolderTree,
  Image,
  LayoutDashboard,
  Languages,
  LogOut,
  MessageSquare,
  Moon,
  NotebookPen,
  Settings,
  StickyNote,
  Sun,
  Boxes,
  Library,
  Link2,
  Quote,
  Zap,
  type LucideIcon,
  UserRound,
} from "lucide-react"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar"
import { Button } from "@/components/ui/button"
import { auth, BLOG_URL, linksQuery, meQuery, statsQuery } from "@/lib/api"
import { useTheme } from "@/lib/theme"

export const Route = createFileRoute("/_app")({
  beforeLoad: async ({ context, location }) => {
    try {
      await context.queryClient.ensureQueryData(meQuery)
    } catch {
      throw redirect({ to: "/login", search: { redirect: location.href } })
    }
  },
  component: Layout,
})

const nav = [
  { items: [{ to: "/", label: "概览", icon: LayoutDashboard, exact: true }] },
  {
    label: "内容",
    items: [
      { to: "/entries", search: { type: "post" }, label: entryTypeLabel.post, icon: FileText },
      { to: "/entries", search: { type: "note" }, label: entryTypeLabel.note, icon: NotebookPen },
      { to: "/entries", search: { type: "page" }, label: entryTypeLabel.page, icon: StickyNote },
      { to: "/categories", label: "分类", icon: FolderTree },
    ],
  },
  {
    label: "栏目",
    items: [
      { to: "/topics", label: "手记专栏", icon: Library },
      { to: "/thoughts", label: "动态", icon: Zap },
      { to: "/says", label: "一言", icon: Quote },
      { to: "/projects", label: "项目", icon: Boxes },
    ],
  },
  {
    label: "互动与资源",
    items: [
      { to: "/links", label: "友链", icon: Link2, badge: "links" },
      { to: "/comments", label: "评论", icon: MessageSquare, badge: "comments" },
      { to: "/files", label: "文件", icon: Image },
      { to: "/translations", label: "翻译", icon: Languages },
      { to: "/settings", label: "设置", icon: Settings },
      { to: "/account", label: "账号", icon: UserRound },
    ],
  },
] as const satisfies {
  label?: string
  items: {
    to: string
    search?: { type: string }
    label: string
    icon: LucideIcon
    exact?: boolean
    badge?: "links" | "comments"
  }[]
}[]

function Layout() {
  const { data: me } = useSuspenseQuery(meQuery)
  const { data: stats } = useQuery(statsQuery)
  const { data: pendingLinks } = useQuery({
    ...linksQuery,
    select: (links) => links.pending,
    staleTime: 60_000,
  })
  const badges = { links: pendingLinks, comments: stats?.pendingComments }
  const { theme, toggle } = useTheme()
  const navigate = useNavigate()

  return (
    <SidebarProvider>
      <Sidebar collapsible="icon">
        <SidebarHeader>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton size="lg" asChild>
                <Link to="/">
                  <img src="/favicon.svg" alt="" className="size-7 rounded-md" />
                  <span className="font-semibold">Driftlog</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarHeader>
        <SidebarContent>
          {nav.map((g, i) => (
            <SidebarGroup key={i}>
              {"label" in g && <SidebarGroupLabel>{g.label}</SidebarGroupLabel>}
              <SidebarMenu>
                {g.items.map((c) => {
                  const badge = "badge" in c ? badges[c.badge] : undefined
                  return (
                    <SidebarMenuItem key={c.label}>
                      <SidebarMenuButton asChild tooltip={c.label}>
                        <Link
                          to={c.to}
                          search={"search" in c ? c.search : undefined}
                          activeOptions={{ exact: "exact" in c }}
                          activeProps={{ "data-active": true }}
                        >
                          <c.icon /> {c.label}
                        </Link>
                      </SidebarMenuButton>
                      {!!badge && <SidebarMenuBadge className="tabular">{badge}</SidebarMenuBadge>}
                    </SidebarMenuItem>
                  )
                })}
              </SidebarMenu>
            </SidebarGroup>
          ))}
        </SidebarContent>
        <SidebarFooter>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton asChild tooltip="打开博客">
                <a href={BLOG_URL} target="_blank" rel="noreferrer">
                  <ExternalLink /> 打开博客
                </a>
              </SidebarMenuButton>
            </SidebarMenuItem>
            <SidebarMenuItem>
              <SidebarMenuButton
                tooltip="退出登录"
                onClick={async () => {
                  await auth.signOut()
                  void navigate({ to: "/login" })
                }}
              >
                <LogOut /> <span className="truncate">{me.email}</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarFooter>
      </Sidebar>
      <SidebarInset className="min-w-0">
        <header className="sticky top-0 z-10 flex h-12 items-center gap-2 border-b bg-background/80 px-3 backdrop-blur">
          <SidebarTrigger />
          <div className="flex-1" />
          <Button
            variant="ghost"
            size="icon"
            onClick={toggle}
            aria-label={theme === "dark" ? "切到亮色" : "切到暗色"}
          >
            {theme === "dark" ? <Sun /> : <Moon />}
          </Button>
        </header>
        <div className="w-full min-w-0 flex-1 px-4 py-6 md:px-8">
          <Outlet />
        </div>
      </SidebarInset>
    </SidebarProvider>
  )
}

/** 页头：标题、说明、右侧操作 */
export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string
  description?: string
  actions?: React.ReactNode
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b pb-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  )
}
