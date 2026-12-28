import { tableFeatures, useTable, type ColumnDef, type RowData } from "@tanstack/react-table"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Pagination, type PaginationProps } from "@/components/pagination"

export const features = tableFeatures({})

/** 表格 + 服务端分页 */
export function DataTable<T extends RowData>({
  columns,
  data,
  empty,
  loading,
  ...pagination
}: PaginationProps & {
  columns: ColumnDef<typeof features, T>[]
  data: T[]
  empty: React.ReactNode
}) {
  const table = useTable({ features, columns, data })
  return (
    <div className="rounded-lg border">
      <Table>
        <TableHeader className="bg-muted">
          {table.getHeaderGroups().map((g) => (
            <TableRow key={g.id}>
              {g.headers.map((h) => (
                <TableHead key={h.id} className="text-xs font-medium text-muted-foreground">
                  {h.isPlaceholder ? null : <table.FlexRender header={h} />}
                </TableHead>
              ))}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody aria-busy={loading} className="aria-busy:opacity-60 motion-safe:transition-opacity">
          {table.getRowModel().rows.length ? (
            table.getRowModel().rows.map((row) => (
              <TableRow key={row.id}>
                {row.getAllCells().map((cell) => (
                  <TableCell key={cell.id}>
                    <table.FlexRender cell={cell} />
                  </TableCell>
                ))}
              </TableRow>
            ))
          ) : (
            <TableRow>
              <TableCell colSpan={columns.length} className="h-32 text-center text-sm text-muted-foreground">
                {loading ? "加载中…" : empty}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
      <Pagination {...pagination} loading={loading} showTotal />
    </div>
  )
}
