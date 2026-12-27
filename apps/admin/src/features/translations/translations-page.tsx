import { useState } from "react"
import { Link } from "@tanstack/react-router"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { z } from "zod"
import { Languages, Loader2, RefreshCw } from "lucide-react"
import { entryType, entryTypeLabel, messageOf } from "@driftlog/client"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { Sheet, SheetContent } from "@/components/ui/sheet"
import { AiQueue } from "@/features/ai/ai-queue"
import { PageHeader } from "@/components/page-header"
import { api, formatTime, unwrap } from "@/lib/api"
import { refreshTranslations, translationsQuery, type Item } from "./queries"
import { TranslationEditor } from "./translation-editor"

const typeFilter = entryType.or(z.literal("all"))

export function TranslationsPage() {
  const qc = useQueryClient()
  const [type, setType] = useState<z.output<typeof typeFilter>>("all")
  const [open, setOpen] = useState<{ item: Item; lang: string } | null>(null)
  const { data, isLoading } = useQuery(translationsQuery)
  const runOne = useMutation({
    mutationFn: ({ id, lang }: { id: number; lang: string }) =>
      unwrap(api.admin.translations({ id })({ lang }).run.post()),
    onSuccess: () => {
      toast("已排队，翻译完成后这里会更新")
      refreshTranslations(qc)
    },
    onError: (e) => toast.error(messageOf(e)),
  })
  const runMissing = useMutation({
    mutationFn: () => unwrap(api.admin.translations["run-missing"].post()),
    onSuccess: (r) => {
      toast(r.queued ? `排了 ${r.queued} 条翻译` : "没有缺失的译文")
      refreshTranslations(qc)
    },
    onError: (e) => toast.error(messageOf(e)),
  })
  const items = data?.items.filter((i) => type === "all" || i.type === type) ?? []
  const langs = data?.languages ?? []

  return (
    <>
      <PageHeader title="翻译" description="每篇内容的各语言译文：查看、手动修改，或让 AI 重新翻译" />
      <Card className="mb-6">
        <CardContent className="flex flex-wrap items-center justify-between gap-4">
          <div className="grid gap-1.5 text-sm">
            <div className="flex items-center gap-2">
              <span className="font-medium">自动翻译</span>
              {data?.enabled ? (
                <Badge variant="secondary">已开启</Badge>
              ) : (
                <Badge variant="outline">未开启</Badge>
              )}
              {data && !data.enabled && (
                <Link to="/settings" className="text-muted-foreground underline underline-offset-4">
                  去「设置」里配置
                </Link>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-muted-foreground">目标语言</span>
              {langs.length ? (
                langs.map((l) => (
                  <Badge key={l} variant="outline" className="font-mono">
                    {l}
                  </Badge>
                ))
              ) : (
                <span className="text-muted-foreground">还没有</span>
              )}
            </div>
          </div>
          <Button
            variant="outline"
            disabled={runMissing.isPending || !data?.enabled}
            onClick={() => runMissing.mutate()}
          >
            <Languages /> 翻译所有缺失的
          </Button>
        </CardContent>
      </Card>
      <AiQueue />

      <Tabs value={type} onValueChange={(v) => setType(typeFilter.parse(v))} className="mb-4">
        <TabsList>
          <TabsTrigger value="all">全部</TabsTrigger>
          {entryType.options.map((t) => (
            <TabsTrigger key={t} value={t}>
              {entryTypeLabel[t]}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      <div className="rounded-lg border">
        <Table>
          <TableHeader className="bg-muted">
            <TableRow>
              <TableHead className="text-xs font-medium text-muted-foreground">标题</TableHead>
              {langs.map((l) => (
                <TableHead key={l} className="font-mono text-xs font-medium text-muted-foreground">
                  {l}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.length ? (
              items.map((item) => (
                <TableRow key={item.id}>
                  <TableCell className="max-w-72">
                    <div className="flex items-center gap-2">
                      <Badge variant="outline" className="shrink-0">
                        {entryTypeLabel[item.type]}
                      </Badge>
                      <span className={item.published ? "truncate" : "truncate text-muted-foreground"}>
                        {item.title}
                      </span>
                      {!item.published && (
                        <span className="shrink-0 text-xs text-muted-foreground">草稿</span>
                      )}
                    </div>
                  </TableCell>
                  {langs.map((lang) => (
                    <TableCell key={lang}>
                      <Cell
                        item={item}
                        lang={lang}
                        busy={runOne.isPending}
                        onRun={() => runOne.mutate({ id: item.id, lang })}
                        onOpen={() => setOpen({ item, lang })}
                      />
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell
                  colSpan={langs.length + 1}
                  className="h-32 text-center text-sm text-muted-foreground"
                >
                  {isLoading ? "加载中…" : "没有内容"}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      <Sheet open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-2xl">
          {open && (
            <TranslationEditor
              key={`${open.item.id}:${open.lang}`}
              item={open.item}
              lang={open.lang}
              onDone={() => setOpen((current) => (current === open ? null : current))}
            />
          )}
        </SheetContent>
      </Sheet>
    </>
  )
}

/** 一格：状态 + 操作 */
function Cell({
  item,
  lang,
  busy,
  onRun,
  onOpen,
}: {
  item: Item
  lang: string
  busy: boolean
  onRun: () => void
  onOpen: () => void
}) {
  const t = item.translations[lang]
  const job = item.jobs[lang]
  const working = job?.state === "waiting" || job?.state === "active"
  const status = (() => {
    if (job?.state === "active")
      return (
        <Badge variant="secondary">
          <Loader2 className="animate-spin" /> 翻译中
        </Badge>
      )
    if (job?.state === "waiting") return <Badge variant="secondary">排队中</Badge>
    if (job?.state === "failed")
      return (
        <Tooltip>
          <TooltipTrigger asChild>
            <Badge variant="destructive">失败</Badge>
          </TooltipTrigger>
          <TooltipContent className="max-w-80">{job.error || "没有错误信息"}</TooltipContent>
        </Tooltip>
      )
    if (!t) return <Badge variant="outline">未翻译</Badge>
    if (t.stale) return <Badge variant="outline">已过期</Badge>
    return <Badge variant="secondary">已翻译</Badge>
  })()
  return (
    <div className="grid gap-1.5">
      <div className="flex items-center gap-2">
        {status}
        {t && <span className="tabular text-xs text-muted-foreground">{formatTime(t.updatedAt)}</span>}
      </div>
      <div className="flex gap-1">
        <Button size="sm" variant="outline" disabled={working || busy} onClick={onRun}>
          {t ? <RefreshCw /> : <Languages />} {t ? "重新翻译" : "翻译"}
        </Button>
        {t && (
          <Button size="sm" variant="ghost" onClick={onOpen}>
            查看/编辑
          </Button>
        )}
      </div>
    </div>
  )
}
