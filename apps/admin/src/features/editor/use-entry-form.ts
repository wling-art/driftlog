import { useEffect } from "react"
import { useBlocker, useNavigate } from "@tanstack/react-router"
import { useQueryClient } from "@tanstack/react-query"
import { useForm, useStore } from "@tanstack/react-form"
import { toast } from "sonner"
import { type EntryInput, type EntryType, messageOf } from "@driftlog/client"
import { api, entriesKey, entryQuery, statsQuery, unwrap } from "@/lib/api"
import { refreshTranslations } from "@/features/translations/queries"

const slugify = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)

export function useEntryForm(id: number | null, initial: EntryInput | null, newType?: EntryType) {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const defaults: EntryInput = {
    type: initial?.type ?? newType ?? "post",
    title: initial?.title ?? "",
    slug: initial?.slug ?? "",
    body: initial?.body ?? "",
    categoryId: initial?.categoryId ?? null,
    tags: initial?.tags ?? [],
    cover: initial?.cover ?? null,
    published: initial?.published ?? false,
    pinned: initial?.pinned ?? false,
    mood: initial?.mood ?? null,
    weather: initial?.weather ?? null,
    topicId: initial?.topicId ?? null,
    subtitle: initial?.subtitle ?? null,
    copyright: initial?.copyright ?? true,
  }

  const form = useForm({
    defaultValues: defaults,
    onSubmit: async ({ value, formApi }) => {
      const body = {
        ...value,
        slug: value.slug || slugify(value.title) || `${value.type}-${Date.now().toString(36)}`,
      }
      try {
        const saved = id
          ? await unwrap(api.admin.entries({ id }).patch(body))
          : await unwrap(api.admin.entries.post(body))
        const { queryKey } = entryQuery(saved.id)
        await qc.cancelQueries({ queryKey })
        qc.setQueryData(queryKey, saved)
        formApi.reset(body)
        void qc.invalidateQueries({ queryKey: entriesKey })
        void qc.invalidateQueries({ queryKey: statsQuery.queryKey })
        refreshTranslations(qc)
        toast.success(value.published ? "已保存并发布" : "草稿已保存")
        if (!id)
          void navigate({
            to: "/entries/$id",
            params: { id: String(saved.id) },
            replace: true,
            ignoreBlocker: true,
          })
      } catch (e) {
        toast.error(`没保存上：${messageOf(e)}。内容还在编辑器里`)
      }
    },
  })
  const errors = useStore(form.store, (s) => s.errors)

  // 有未保存的改动时拦住离开；读实时的 form.state，不用渲染时的 dirty
  useBlocker({
    shouldBlockFn: () => form.state.isDirty && !confirm("有没保存的内容，确定离开？"),
    enableBeforeUnload: () => form.state.isDirty,
  })

  useEffect(() => {
    if (errors.length) toast.error("有字段没填对，看右侧标红的地方")
  }, [errors])

  return form
}
