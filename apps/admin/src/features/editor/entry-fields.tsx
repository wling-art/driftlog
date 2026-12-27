import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { Languages } from "lucide-react"
import { entryInput, entryType, type EntryType, entryTypeLabel, messageOf } from "@driftlog/client"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { refreshTranslations } from "@/features/translations/queries"
import { api, categoriesQuery, topicsQuery, unwrap } from "@/lib/api"
import type { useEntryForm } from "./use-entry-form"

export function EntryFields({
  form,
  id,
  type,
}: {
  form: ReturnType<typeof useEntryForm>
  id: number | null
  type: EntryType
}) {
  const categories = useQuery(categoriesQuery)
  const topics = useQuery(topicsQuery)
  return (
    <aside className="grid content-start gap-5 p-4 md:p-6">
      <form.Field name="type">
        {(f) => (
          <Field label="类型">
            <Select value={f.state.value} onValueChange={(v) => f.handleChange(entryType.parse(v))}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {entryType.options.map((t) => (
                  <SelectItem key={t} value={t}>
                    {entryTypeLabel[t]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        )}
      </form.Field>
      <form.Field
        name="slug"
        validators={{
          onBlur: ({ value }) =>
            value && !entryInput.shape.slug.safeParse(value).success ? "只能用小写字母、数字和 -" : undefined,
        }}
      >
        {(f) => (
          <Field label="Slug" hint="网址里的名字，留空按标题生成" error={f.state.meta.errors[0]}>
            <Input
              className="font-mono"
              value={f.state.value}
              onChange={(e) => f.handleChange(e.target.value)}
              placeholder="hello-world"
              aria-invalid={!f.state.meta.isValid}
            />
          </Field>
        )}
      </form.Field>
      {type === "note" && (
        <form.Field name="topicId">
          {(f) => (
            <Field label="专栏">
              <Select
                value={f.state.value ? String(f.state.value) : "none"}
                onValueChange={(v) => f.handleChange(v === "none" ? null : Number(v))}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">不归专栏</SelectItem>
                  {topics.data?.map((t) => (
                    <SelectItem key={t.id} value={String(t.id)}>
                      {t.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          )}
        </form.Field>
      )}
      {type === "page" && (
        <form.Field name="subtitle">
          {(f) => (
            <Field label="副标题" hint="显示在页面标题下面那一行">
              <Input value={f.state.value ?? ""} onChange={(e) => f.handleChange(e.target.value || null)} />
            </Field>
          )}
        </form.Field>
      )}
      {type === "post" && (
        <form.Field name="categoryId">
          {(f) => (
            <Field label="分类">
              <Select
                value={f.state.value ? String(f.state.value) : "none"}
                onValueChange={(v) => f.handleChange(v === "none" ? null : Number(v))}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">不分类</SelectItem>
                  {categories.data?.map((c) => (
                    <SelectItem key={c.id} value={String(c.id)}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          )}
        </form.Field>
      )}
      <form.Field name="tags">
        {(f) => (
          <Field label="标签" hint="用逗号分开">
            <Input
              defaultValue={f.state.value.join(", ")}
              onChange={(e) =>
                f.handleChange([
                  ...new Set(
                    e.target.value
                      .split(/[,，]/)
                      .map((t) => t.trim())
                      .filter(Boolean),
                  ),
                ])
              }
            />
          </Field>
        )}
      </form.Field>
      <form.Field name="cover">
        {(f) => (
          <Field label="封面图" hint="图片地址，可以先粘贴进正文拿到">
            <Input
              value={f.state.value ?? ""}
              onChange={(e) => f.handleChange(e.target.value || null)}
              placeholder="https://…"
            />
          </Field>
        )}
      </form.Field>
      {type === "note" && (
        <div className="grid grid-cols-2 gap-3">
          <form.Field name="mood">
            {(f) => (
              <Field label="心情">
                <Input
                  value={f.state.value ?? ""}
                  onChange={(e) => f.handleChange(e.target.value || null)}
                  placeholder="平静"
                />
              </Field>
            )}
          </form.Field>
          <form.Field name="weather">
            {(f) => (
              <Field label="天气">
                <Input
                  value={f.state.value ?? ""}
                  onChange={(e) => f.handleChange(e.target.value || null)}
                  placeholder="晴"
                />
              </Field>
            )}
          </form.Field>
        </div>
      )}
      <div className="grid gap-3 rounded-md border p-3">
        <form.Field name="published">
          {(f) => (
            <label className="flex items-center justify-between text-sm">
              发布 <Switch checked={f.state.value} onCheckedChange={f.handleChange} />
            </label>
          )}
        </form.Field>
        {type !== "page" && (
          <form.Field name="copyright">
            {(f) => (
              <label className="flex items-center justify-between text-sm">
                文末版权声明 <Switch checked={f.state.value} onCheckedChange={f.handleChange} />
              </label>
            )}
          </form.Field>
        )}
        <form.Field name="pinned">
          {(f) => (
            <label className="flex items-center justify-between text-sm">
              置顶 <Switch checked={f.state.value} onCheckedChange={f.handleChange} />
            </label>
          )}
        </form.Field>
      </div>
      {id && <TranslateEntry id={id} />}
    </aside>
  )
}

function TranslateEntry({ id }: { id: number }) {
  const qc = useQueryClient()
  const [lang, setLang] = useState("en")
  const translate = useMutation({
    mutationFn: () => unwrap(api.admin.entries({ id }).translate.post({ lang })),
    onSuccess: () => {
      refreshTranslations(qc)
      toast("翻译已排队，完成后博客上会出现语言切换")
    },
    onError: (e) => toast.error(messageOf(e)),
  })
  return (
    <Field label="AI 翻译" hint="在「设置」里配置 AI；发布后会自动翻译">
      <div className="flex gap-2">
        <Select value={lang} onValueChange={setLang}>
          <SelectTrigger className="flex-1">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="en">English</SelectItem>
            <SelectItem value="ja">日本語</SelectItem>
          </SelectContent>
        </Select>
        <Button
          type="button"
          variant="outline"
          disabled={translate.isPending}
          onClick={() => translate.mutate()}
        >
          <Languages /> 翻译
        </Button>
      </div>
    </Field>
  )
}

function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string
  hint?: string
  error?: string
  children: React.ReactNode
}) {
  return (
    <div className="grid gap-1.5">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      {children}
      {error ? (
        <p className="text-xs text-destructive">{error}</p>
      ) : (
        hint && <p className="text-xs text-muted-foreground">{hint}</p>
      )}
    </div>
  )
}
