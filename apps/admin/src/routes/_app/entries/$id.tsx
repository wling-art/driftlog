import { createFileRoute } from "@tanstack/react-router"
import { useQuery } from "@tanstack/react-query"
import { z } from "zod"
import { entryType } from "@driftlog/client"
import { Skeleton } from "@/components/ui/skeleton"
import { EntryEditor } from "@/features/editor/entry-editor"
import { entryQuery } from "@/lib/api"

export const Route = createFileRoute("/_app/entries/$id")({
  validateSearch: z.object({ type: entryType.optional() }),
  component: EditorPage,
})

function EditorPage() {
  const { id: param } = Route.useParams()
  const { type } = Route.useSearch()
  const id = param === "new" ? null : Number(param)
  const { data, isPending, isError } = useQuery(entryQuery(id))
  if (id !== null && isPending) return <Skeleton className="h-[70vh] w-full" />
  if (id !== null && (isError || !data))
    return <p className="text-sm text-destructive">没找到这篇，可能已经删了。</p>
  return <EntryEditor key={param} id={id} newType={type} initial={data ?? null} />
}
