import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { messageOf } from "@driftlog/client"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { api, unwrap } from "@/lib/api"
import { refreshTranslations, translationQuery, type Item } from "./queries"

export function TranslationEditor({ item, lang, onDone }: { item: Item; lang: string; onDone: () => void }) {
  const detail = useQuery(translationQuery(item.id, lang))
  // 只用本次打开后取到的译文初始化表单，不能先填入缓存中的旧稿。
  const data = detail.isFetchedAfterMount && detail.isSuccess ? detail.data : undefined
  return (
    <>
      <SheetHeader>
        <SheetTitle>
          {item.title} <span className="font-mono text-sm text-muted-foreground">· {lang}</span>
        </SheetTitle>
        <SheetDescription>
          {data
            ? data.model
              ? `由 ${data.model} 翻译`
              : "手动编辑过或导入的译文"
            : detail.error
              ? "加载失败"
              : "加载中…"}
        </SheetDescription>
      </SheetHeader>
      {detail.error && <p className="px-4 text-sm text-destructive">{messageOf(detail.error)}</p>}
      {data && <EditorBody id={item.id} lang={lang} data={data} onDone={onDone} />}
    </>
  )
}

function EditorBody({
  id,
  lang,
  data,
  onDone,
}: {
  id: number
  lang: string
  data: { title: string; body: string; html: string; editable: boolean }
  onDone: () => void
}) {
  const qc = useQueryClient()
  const [title, setTitle] = useState(data.title)
  const [body, setBody] = useState(data.body)
  const [confirm, setConfirm] = useState(false)
  const finish = () => {
    refreshTranslations(qc, { id, lang })
    onDone()
  }
  const save = useMutation({
    mutationFn: () => unwrap(api.admin.translations({ id })({ lang }).put({ title, body })),
    onSuccess: () => {
      toast.success("译文已保存")
      finish()
    },
    onError: (e) => toast.error(`没保存上：${messageOf(e)}`),
  })
  const remove = useMutation({
    mutationFn: () => unwrap(api.admin.translations({ id })({ lang }).delete()),
    onSuccess: () => {
      toast("译文已删除")
      finish()
    },
    onError: (e) => toast.error(messageOf(e)),
  })
  return (
    <div className="grid gap-4 px-4 pb-4">
      <div className="grid gap-1.5">
        <Label htmlFor="tr-title">标题</Label>
        <Input id="tr-title" value={title} onChange={(e) => setTitle(e.target.value)} />
      </div>
      {data.editable ? (
        <div className="grid gap-1.5">
          <Label htmlFor="tr-body">正文（Markdown）</Label>
          <Textarea
            id="tr-body"
            className="min-h-96 font-mono text-sm"
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />
        </div>
      ) : (
        <div className="grid gap-1.5">
          <Label>正文预览</Label>
          <p className="text-xs text-muted-foreground">导入的旧译文没有 Markdown 原文，重新翻译后可以编辑</p>
          {/* 服务端渲染的 HTML，来源和 markdown-preview 一样可信 */}
          <div className="md-preview rounded-md border p-3" dangerouslySetInnerHTML={{ __html: data.html }} />
        </div>
      )}
      <div className="flex justify-between gap-2">
        <Button
          variant="outline"
          onClick={() => setConfirm(true)}
          disabled={save.isPending || remove.isPending}
        >
          删除译文
        </Button>
        {data.editable && (
          <Button
            onClick={() => save.mutate()}
            disabled={save.isPending || remove.isPending || !title.trim() || !body.trim()}
          >
            {save.isPending ? "保存中…" : "保存"}
          </Button>
        )}
      </div>
      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>删除这份 {lang} 译文？</AlertDialogTitle>
            <AlertDialogDescription>博客上的这个语言版本会消失，之后可以重新翻译。</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => remove.mutate()}>
              删除
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
