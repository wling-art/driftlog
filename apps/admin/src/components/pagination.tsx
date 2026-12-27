import { useEffect, useEffectEvent } from "react"
import { Button } from "@/components/ui/button"

export type PaginationProps = {
  page: number
  pageSize: number
  total: number | undefined
  loading: boolean
  onPage: (page: number, replace: boolean) => void
}

export function Pagination({
  page,
  pageSize,
  total,
  loading,
  onPage,
  showTotal,
}: PaginationProps & { showTotal?: boolean }) {
  const pages = total === undefined ? undefined : Math.max(1, Math.ceil(total / pageSize))
  const current = Math.min(page, pages ?? page)
  const disabled = loading || pages === undefined || current !== page
  const replacePage = useEffectEvent((lastPage: number) => onPage(lastPage, true))
  useEffect(() => {
    if (!loading && current !== page) replacePage(current)
  }, [loading, current, page])

  if (!showTotal && (pages === undefined || pages === 1)) return null
  return (
    <nav
      aria-label="分页"
      className={
        showTotal
          ? "flex items-center justify-between border-t px-4 py-2 text-sm text-muted-foreground"
          : "mt-6 flex justify-end"
      }
    >
      {showTotal && (
        <span className="tabular">
          共 {total ?? "…"} 条 · 第 {current} / {pages ?? "…"} 页
        </span>
      )}
      <div className="flex gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={disabled || page <= 1}
          onClick={() => onPage(page - 1, false)}
        >
          上一页
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={disabled || page >= pages}
          onClick={() => onPage(page + 1, false)}
        >
          下一页
        </Button>
      </div>
    </nav>
  )
}
