import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Badge } from '@/components/ui/badge'
import { Checkbox } from '@/components/ui/checkbox'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import type { CustomerRow } from '@/lib/customers'
import { countryName, formatDate, formatRelative } from '@/lib/format'
import { cn } from '@/lib/utils'

interface ListProps {
  items: CustomerRow[]
  selected: Set<string>
  onSelect: (id: string, on: boolean) => void
  onSelectAll: (on: boolean) => void
  /** False when the user has no bulk action: no checkboxes then. */
  selectable: boolean
}

const location = (c: CustomerRow) => [c.city, countryName(c.countryCode)].filter(Boolean).join(', ')

function NameLink({ customer: c, className }: { customer: CustomerRow; className?: string }) {
  return (
    <Link to={`/customers/${c.id}`} className={cn('font-semibold hover:text-primary hover:underline', className)}>
      {c.name}
    </Link>
  )
}

export function CustomerTable({ items, selected, onSelect, onSelectAll, selectable }: ListProps) {
  const { t } = useTranslation()
  const all = items.length > 0 && items.every((c) => selected.has(c.id))
  const some = !all && items.some((c) => selected.has(c.id))

  return (
    <div className="overflow-x-auto rounded-lg border">
      <Table>
        <TableHeader className="bg-field">
          <TableRow className="hover:bg-transparent">
            {selectable && (
              <TableHead className="w-10">
                <Checkbox
                  checked={all ? true : some ? 'indeterminate' : false}
                  onCheckedChange={(v) => onSelectAll(v === true)}
                  aria-label={t('customers.selectAll')}
                />
              </TableHead>
            )}
            <TableHead>{t('customers.fields.code')}</TableHead>
            <TableHead>{t('customers.fields.name')}</TableHead>
            <TableHead>{t('customers.fields.type')}</TableHead>
            <TableHead>{t('customers.fields.grade')}</TableHead>
            <TableHead>{t('customers.fields.location')}</TableHead>
            <TableHead>{t('customers.fields.contact')}</TableHead>
            <TableHead>{t('customers.fields.owner')}</TableHead>
            <TableHead>{t('customers.fields.lastActivity')}</TableHead>
            <TableHead>{t('customers.fields.createdAt')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((c) => (
            <TableRow key={c.id} data-state={selected.has(c.id) ? 'selected' : undefined} className="hover:bg-row-hover">
              {selectable && (
                <TableCell>
                  <Checkbox
                    checked={selected.has(c.id)}
                    onCheckedChange={(v) => onSelect(c.id, v === true)}
                    aria-label={t('customers.selectOne', { name: c.name })}
                  />
                </TableCell>
              )}
              <TableCell className="font-mono text-xs text-muted-foreground">{c.code}</TableCell>
              <TableCell className="max-w-64 truncate">
                <NameLink customer={c} />
              </TableCell>
              <TableCell>{c.type?.name}</TableCell>
              <TableCell>{c.grade?.name}</TableCell>
              <TableCell className="max-w-48 truncate">{location(c)}</TableCell>
              <TableCell className="max-w-40 truncate">{c.primaryContact?.name}</TableCell>
              <TableCell className="max-w-40 truncate">{c.owner.name}</TableCell>
              <TableCell className="whitespace-nowrap text-muted-foreground" title={formatDate(c.lastActivityAt)}>
                {formatRelative(c.lastActivityAt)}
              </TableCell>
              <TableCell className="whitespace-nowrap text-muted-foreground">{formatDate(c.createdAt)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}

export function CustomerCards({ items, selected, onSelect, selectable }: ListProps) {
  const { t } = useTranslation()
  return (
    <ul className="flex flex-col gap-2">
      {items.map((c) => (
        <li key={c.id} className={cn('flex gap-3 rounded-lg border p-3', selected.has(c.id) && 'border-primary/40 bg-primary-bg')}>
          {selectable && (
            <Checkbox
              className="mt-1"
              checked={selected.has(c.id)}
              onCheckedChange={(v) => onSelect(c.id, v === true)}
              aria-label={t('customers.selectOne', { name: c.name })}
            />
          )}
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <div className="flex min-w-0 flex-col">
              <NameLink customer={c} className="truncate" />
              <span className="font-mono text-xs text-muted-foreground">{c.code}</span>
            </div>
            <div className="flex flex-wrap gap-1">
              {c.type && <Badge variant="secondary">{c.type.name}</Badge>}
              {c.grade && <Badge variant="outline">{c.grade.name}</Badge>}
            </div>
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-sm">
              {location(c) && (
                <>
                  <dt className="text-muted-foreground">{t('customers.fields.location')}</dt>
                  <dd className="truncate">{location(c)}</dd>
                </>
              )}
              {c.primaryContact && (
                <>
                  <dt className="text-muted-foreground">{t('customers.fields.contact')}</dt>
                  <dd className="truncate">{c.primaryContact.name}</dd>
                </>
              )}
              <dt className="text-muted-foreground">{t('customers.fields.owner')}</dt>
              <dd className="truncate">{c.owner.name}</dd>
              <dt className="text-muted-foreground">{t('customers.fields.lastActivity')}</dt>
              <dd>{formatRelative(c.lastActivityAt)}</dd>
            </dl>
          </div>
        </li>
      ))}
    </ul>
  )
}
