import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { ColumnHeader, type SortDir } from '@/components/column-header'
import { TypeBadge } from '@/components/type-badge'
import { Badge } from '@/components/ui/badge'
import { Checkbox } from '@/components/ui/checkbox'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useRowLink } from '@/hooks/use-row-link'
import { useCan } from '@/lib/auth'
import { useActiveUsers, useLookup, type CustomerQuery, type CustomerRow, type CustomerSort, type FilterKey } from '@/lib/customers'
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

/** Sorts that start with the newest. */
const NEWEST_FIRST: CustomerSort[] = ['newest', 'lastActivity', 'createdAt']

export function CustomerTable({
  items,
  selected,
  onSelect,
  onSelectAll,
  selectable,
  query,
  onQuery,
}: ListProps & { query: CustomerQuery; onQuery: (changes: Record<string, string | undefined>) => void }) {
  const { t } = useTranslation()
  const rowLink = useRowLink()
  const types = useLookup('type')
  const grades = useLookup('grade')
  // Other users can't be listed without user.manage (server).
  const showOwners = useCan()('user.manage')
  const owners = useActiveUsers(showOwners)

  const sorting = (sort: CustomerSort) => ({
    dir: query.sort === sort ? (query.dir ?? (NEWEST_FIRST.includes(sort) ? 'desc' : 'asc')) : undefined,
    onSort: (dir: SortDir) => onQuery({ sort, dir }),
  })
  const filtering = (key: FilterKey, options: { id: string; name: string }[] | undefined) => ({
    value: query.filters[key] ?? '',
    active: !!query.filters[key],
    options: [{ value: '', label: t('customers.any') }, ...(options ?? []).map((o) => ({ value: o.id, label: o.name }))],
    onChange: (v: string) => onQuery({ [key]: v || undefined }),
  })
  const all = items.length > 0 && items.every((c) => selected.has(c.id))
  const some = !all && items.some((c) => selected.has(c.id))

  return (
    <div className="overflow-x-auto rounded-lg border bg-card">
      <Table>
        <TableHeader className="bg-table-head">
          <TableRow className="hover:bg-transparent has-aria-expanded:bg-transparent">
            {selectable && (
              <TableHead className="w-10">
                <Checkbox
                  checked={all ? true : some ? 'indeterminate' : false}
                  onCheckedChange={(v) => onSelectAll(v === true)}
                  aria-label={t('customers.selectAll')}
                />
              </TableHead>
            )}
            <ColumnHeader label={t('customers.fields.code')} {...sorting('newest')} />
            <ColumnHeader label={t('customers.fields.name')} {...sorting('name')} />
            <ColumnHeader label={t('customers.fields.type')} {...sorting('type')} filter={filtering('typeId', types.data)} />
            <ColumnHeader label={t('customers.fields.grade')} {...sorting('grade')} filter={filtering('gradeId', grades.data)} />
            <ColumnHeader label={t('customers.fields.location')} {...sorting('location')} />
            <TableHead>{t('customers.fields.contact')}</TableHead>
            <ColumnHeader
              label={t('customers.fields.owner')}
              {...sorting('owner')}
              filter={showOwners ? filtering('ownerId', owners.data?.map((u) => ({ id: u.id, name: u.name || u.email }))) : undefined}
            />
            <ColumnHeader label={t('customers.fields.lastActivity')} {...sorting('lastActivity')} />
            <ColumnHeader label={t('customers.fields.createdAt')} {...sorting('createdAt')} />
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((c) => (
            <TableRow key={c.id} data-state={selected.has(c.id) ? 'selected' : undefined} className="cursor-pointer hover:bg-row-hover" {...rowLink(`/customers/${c.id}`)}>
              {selectable && (
                <TableCell data-row-control className="cursor-default">
                  <Checkbox
                    checked={selected.has(c.id)}
                    onCheckedChange={(v) => onSelect(c.id, v === true)}
                    aria-label={t('customers.selectOne', { name: c.name })}
                  />
                </TableCell>
              )}
              <TableCell className="font-mono text-xs text-foreground">{c.code}</TableCell>
              <TableCell className="max-w-64 truncate">
                <NameLink customer={c} />
              </TableCell>
              <TableCell>{c.type && <TypeBadge type={c.type} />}</TableCell>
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
  const rowLink = useRowLink()
  return (
    <ul className="flex flex-col gap-2">
      {items.map((c) => (
        <li
          key={c.id}
          className={cn('flex cursor-pointer gap-3 rounded-lg border bg-card p-3', selected.has(c.id) && 'border-primary/40 bg-primary-bg')}
          {...rowLink(`/customers/${c.id}`)}
        >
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
              <span className="font-mono text-xs text-foreground">{c.code}</span>
            </div>
            <div className="flex flex-wrap gap-1">
              {c.type && <TypeBadge type={c.type} />}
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
