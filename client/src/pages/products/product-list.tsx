import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { ColumnHeader, type SortDir } from '@/components/column-header'
import { ProductThumb } from '@/components/product-thumb'
import { Badge } from '@/components/ui/badge'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useRowLink } from '@/hooks/use-row-link'
import { formatDate, formatDateTime } from '@/lib/format'
import type { ProductDetail, ProductSort } from '@/lib/products'

export function ProductTable({
  items,
  sort,
  dir,
  onQuery,
}: {
  items: ProductDetail[]
  sort: ProductSort
  dir: SortDir | undefined
  onQuery: (changes: Record<string, string | undefined>) => void
}) {
  const { t } = useTranslation()
  const rowLink = useRowLink()
  const sorting = (by: ProductSort) => ({
    dir: sort === by ? (dir ?? (by === 'updatedAt' ? 'desc' : 'asc')) : undefined,
    onSort: (d: SortDir) => onQuery({ sort: by, dir: d }),
  })
  return (
    <div className="overflow-x-auto rounded-lg border bg-card">
      {/* Fixed shares: the long names and descriptions would take the room of the rest. */}
      <Table className="min-w-240 table-fixed">
        <TableHeader className="bg-table-head">
          <TableRow className="hover:bg-transparent has-aria-expanded:bg-transparent">
            <TableHead className="w-[8%]">{t('products.image')}</TableHead>
            <ColumnHeader label={t('products.fields.name')} className="w-[30%]" {...sorting('name')} />
            <TableHead className="w-[30%]">{t('products.fields.description')}</TableHead>
            <ColumnHeader label={t('products.fields.sku')} className="w-[18%]" {...sorting('sku')} />
            <ColumnHeader label={t('products.updatedAt')} className="w-[14%]" {...sorting('updatedAt')} />
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((p) => (
            <TableRow key={p.id} className="cursor-pointer hover:bg-row-hover" {...rowLink(`/products/${p.id}`)}>
              <TableCell>
                <ProductThumb product={p} className="size-12" />
              </TableCell>
              <TableCell className="whitespace-normal" title={p.name}>
                <Link to={`/products/${p.id}`} className="line-clamp-2 font-semibold hover:text-primary hover:underline">
                  {p.name}
                </Link>
                {!p.isActive && (
                  <Badge variant="outline" className="text-muted-foreground">
                    {t('products.inactive')}
                  </Badge>
                )}
              </TableCell>
              <TableCell className="truncate text-muted-foreground" title={p.description ?? undefined}>
                {p.description}
              </TableCell>
              <TableCell className="truncate font-mono text-sm font-medium" title={p.sku}>
                {p.sku}
              </TableCell>
              <TableCell className="whitespace-nowrap text-muted-foreground" title={formatDateTime(p.updatedAt)}>
                {formatDate(p.updatedAt)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}

/** Phones: the table is too wide for them. */
export function ProductCards({ items }: { items: ProductDetail[] }) {
  const { t } = useTranslation()
  return (
    <ul className="flex flex-col gap-2">
      {items.map((p) => (
        <li key={p.id}>
          <Link
            to={`/products/${p.id}`}
            className="flex gap-3 rounded-lg border bg-card p-3 transition-colors outline-none hover:border-primary/40 hover:bg-primary-bg focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ProductThumb product={p} className="size-16" />
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="line-clamp-2 font-medium">{p.name}</span>
              <span className="truncate font-mono text-sm">{p.sku}</span>
              {!p.isActive && (
                <Badge variant="outline" className="mt-auto">
                  {t('products.inactive')}
                </Badge>
              )}
            </div>
          </Link>
        </li>
      ))}
    </ul>
  )
}
