import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { ProductThumb } from '@/components/product-thumb'
import { Badge } from '@/components/ui/badge'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { formatDate, formatRelative } from '@/lib/format'
import type { ProductDetail } from '@/lib/products'

export function ProductTable({ items }: { items: ProductDetail[] }) {
  const { t } = useTranslation()
  return (
    <div className="overflow-x-auto rounded-lg border">
      <Table>
        <TableHeader className="bg-field">
          <TableRow className="hover:bg-transparent">
            <TableHead className="w-14">{t('products.image')}</TableHead>
            <TableHead>{t('products.fields.sku')}</TableHead>
            <TableHead>{t('products.fields.name')}</TableHead>
            <TableHead>{t('products.fields.description')}</TableHead>
            <TableHead>{t('products.fields.status')}</TableHead>
            <TableHead>{t('products.updatedAt')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((p) => (
            <TableRow key={p.id} className="hover:bg-row-hover">
              <TableCell>
                <ProductThumb product={p} className="size-9" />
              </TableCell>
              <TableCell className="font-mono text-xs whitespace-nowrap text-muted-foreground">{p.sku}</TableCell>
              <TableCell className="max-w-80 truncate" title={p.name}>
                <Link to={`/products/${p.id}`} className="font-semibold hover:text-primary hover:underline">
                  {p.name}
                </Link>
              </TableCell>
              <TableCell className="max-w-96 truncate text-muted-foreground" title={p.description ?? undefined}>
                {p.description}
              </TableCell>
              <TableCell>
                <Badge variant={p.isActive ? 'secondary' : 'outline'}>{t(p.isActive ? 'products.status.active' : 'products.status.inactive')}</Badge>
              </TableCell>
              <TableCell className="whitespace-nowrap text-muted-foreground" title={formatDate(p.updatedAt)}>
                {formatRelative(p.updatedAt)}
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
            className="flex gap-3 rounded-lg border p-3 transition-colors outline-none hover:border-primary/40 hover:bg-primary-bg focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ProductThumb product={p} className="size-16" />
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="line-clamp-2 font-medium">{p.name}</span>
              <span className="truncate font-mono text-xs text-muted-foreground">{p.sku}</span>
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
