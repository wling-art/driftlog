import { useState } from "react"
import { useStore } from "@tanstack/react-form"
import { z } from "zod"
import { ExternalLink } from "lucide-react"
import { cn } from "cn"
import { entryInput, type EntryInput, type EntryType, entryTypeLabel } from "@driftlog/client"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { api, blogPath, unwrap } from "@/lib/api"
import { EntryFields } from "./entry-fields"
import { MarkdownEditor } from "./markdown-editor"
import { MarkdownPreview } from "./markdown-preview"
import { useEntryForm } from "./use-entry-form"

const paneSchema = z.enum(["edit", "preview"])

const upload = async (file: File) => {
  const f = await unwrap(api.admin.files.post({ file }))
  return f.url
}

export function EntryEditor({
  id,
  initial,
  newType,
}: {
  id: number | null
  initial: EntryInput | null
  newType?: EntryType
}) {
  const [pane, setPane] = useState<z.output<typeof paneSchema>>("edit")
  const form = useEntryForm(id, initial, newType)
  const save = () => void form.handleSubmit()
  const dirty = useStore(form.store, (s) => s.isDirty)
  const body = useStore(form.store, (s) => s.values.body)
  const type = useStore(form.store, (s) => s.values.type)

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
      className="-mx-4 -my-6 flex min-h-[calc(100dvh-3rem)] flex-col md:-mx-8"
    >
      <div className="flex flex-wrap items-center gap-3 border-b px-4 py-3 md:px-8">
        <form.Field name="title" validators={{ onSubmit: entryInput.shape.title }}>
          {(f) => (
            <Input
              value={f.state.value}
              onChange={(e) => f.handleChange(e.target.value)}
              placeholder={`${entryTypeLabel[type]}标题`}
              aria-label="标题"
              aria-invalid={!f.state.meta.isValid}
              className="h-10 min-w-0 flex-1 border-0 px-0 text-xl font-semibold shadow-none focus-visible:ring-0 md:text-xl dark:bg-transparent"
            />
          )}
        </form.Field>
        <span className="text-xs text-muted-foreground">
          {dirty ? "有改动未保存" : id ? "已保存" : "新的"}
        </span>
        {initial?.published && (
          <Button variant="ghost" size="sm" asChild>
            <a href={blogPath(initial.type, initial.slug)} target="_blank" rel="noreferrer">
              <ExternalLink /> 查看
            </a>
          </Button>
        )}
        <form.Subscribe selector={(s) => s.isSubmitting}>
          {(busy) => (
            <Button type="submit" disabled={busy}>
              {busy ? "保存中…" : "保存"} <kbd className="ml-1 text-xs opacity-60">⌘S</kbd>
            </Button>
          )}
        </form.Subscribe>
      </div>

      {/* 宽屏：编辑 | 预览 | 属性；中屏：编辑 / 预览切换 + 属性；窄屏：上下叠 */}
      <div className="grid flex-1 grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="grid min-w-0 grid-cols-1 grid-rows-[auto_1fr] border-b lg:border-r lg:border-b-0 2xl:grid-cols-2 2xl:grid-rows-1">
          <div className="border-b px-4 py-2 2xl:hidden">
            <Tabs value={pane} onValueChange={(v) => setPane(paneSchema.parse(v))}>
              <TabsList aria-label="正文视图">
                <TabsTrigger value="edit">编辑</TabsTrigger>
                <TabsTrigger value="preview">预览</TabsTrigger>
              </TabsList>
            </Tabs>
          </div>
          <div className={cn("min-w-0 px-2 2xl:border-r", pane !== "edit" && "max-2xl:hidden")}>
            <form.Field name="body">
              {(f) => (
                <MarkdownEditor
                  value={f.state.value}
                  onChange={f.handleChange}
                  onUpload={upload}
                  onSave={save}
                />
              )}
            </form.Field>
          </div>
          <div className={cn("min-w-0 overflow-auto p-6", pane !== "preview" && "max-2xl:hidden")}>
            <MarkdownPreview markdown={body} />
          </div>
        </div>

        <EntryFields form={form} id={id} type={type} />
      </div>
    </form>
  )
}
