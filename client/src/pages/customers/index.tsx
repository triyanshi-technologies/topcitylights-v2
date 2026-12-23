import { useMutation } from '@tanstack/react-query'
import { DownloadIcon, LockIcon, PlusIcon, RotateCwIcon, SearchIcon, SearchXIcon, UploadIcon, UsersIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router'
import { ListEmpty, LoadError, RowsSkeleton } from '@/components/list-states'
import { PageHeader } from '@/components/page-header'
import { PageNav } from '@/components/page-nav'
import { Button } from '@/components/ui/button'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'
import { useIsMobile } from '@/hooks/use-mobile'
import { useCan } from '@/lib/auth'
import {
  bulkActionsFor,
  CUSTOMERS_KEY,
  downloadExport,
  FILTER_KEYS,
  filterQs,
  MIN_SEARCH,
  readQuery,
  SORTS,
  useCustomerCount,
  type CustomerRow,
  type FilterKey,
} from '@/lib/customers'
import { usePaged } from '@/lib/paged'
import { BulkBar } from './bulk-bar'
import { CustomerDialog } from './customer-dialog'
import { CustomerCards, CustomerTable } from './customer-list'
import { ActiveCustomerFilters, CustomerFilters } from './filters'
import { ImportDialog } from './import-dialog'

/** Customers: search, filters and sort live in the URL, so any list can be shared or reloaded. */
export default function CustomersPage() {
  const { t } = useTranslation()
  const can = useCan()
  const isMobile = useIsMobile()
  const [params, setParams] = useSearchParams()
  const query = readQuery(params)
  const key = filterQs(query)
  const [importing, setImporting] = useState(false)
  const [creating, setCreating] = useState(false)

  /** One URL change; empty values are removed. */
  const update = (changes: Record<string, string | undefined>) =>
    setParams((prev) => {
      const next = new URLSearchParams(prev)
      for (const [k, v] of Object.entries(changes)) {
        if (v) next.set(k, v)
        else next.delete(k)
      }
      // A range the wrong way round finds nothing: the date just picked wins.
      if ((next.get('createdFrom') ?? '') > (next.get('createdTo') ?? '9')) next.delete('createdFrom' in changes ? 'createdTo' : 'createdFrom')
      next.delete('page')
      return next
    })

  // Search: typed here, written to the URL 300 ms after the last key.
  const [search, setSearch] = useState(query.q)
  useEffect(() => {
    if (search === query.q) return
    const id = setTimeout(
      () =>
        setParams(
          (prev) => {
            const next = new URLSearchParams(prev)
            if (search.trim()) next.set('q', search)
            else next.delete('q')
            next.delete('page')
            return next
          },
          { replace: true },
        ),
      300,
    )
    return () => clearTimeout(id)
  }, [search, query.q, setParams])

  const list = usePaged<CustomerRow>([...CUSTOMERS_KEY, 'list'], `/customers${filterQs(query, { sort: query.sort, dir: query.dir })}`, { inUrl: true })
  const count = useCustomerCount(query)
  const exportCsv = useMutation({ mutationFn: () => downloadExport(query) })

  // Selection belongs to one list: changing search or filters starts empty.
  const [selection, setSelection] = useState({ key, ids: new Set<string>() })
  const selected = selection.key === key ? selection.ids : new Set<string>()
  const select = (ids: string[], on: boolean) => {
    const next = new Set(selected)
    for (const id of ids) {
      if (on) next.add(id)
      else next.delete(id)
    }
    setSelection({ key, ids: next })
  }
  const actions = bulkActionsFor(can)

  if (!can('customer.read')) {
    return <ListEmpty icon={LockIcon} title={t('customers.noAccessTitle')} description={t('customers.noAccessDescription')} />
  }

  const clearSearch = () => {
    setSearch('')
    update({ q: undefined })
  }
  const clearFilters = () => update(Object.fromEntries(FILTER_KEYS.map((k) => [k, undefined])))
  const filtered = query.q.trim().length >= MIN_SEARCH || Object.keys(query.filters).length > 0
  const shortSearch = search.trim().length > 0 && search.trim().length < MIN_SEARCH
  const listProps = {
    items: list.items,
    selected,
    selectable: actions.length > 0,
    onSelect: (id: string, on: boolean) => select([id], on),
    onSelectAll: (on: boolean) => select(list.items.map((c) => c.id), on),
  }

  return (
    <div className="flex flex-col">
      <PageHeader
        title={t('customers.title')}
        description={t('customers.description')}
        actions={
          <>
            {can('customer.import') && (
              <Button variant="outline" onClick={() => setImporting(true)}>
                <UploadIcon data-icon="inline-start" />
                {t('customers.import.button')}
              </Button>
            )}
            {can('customer.export') && (
              <Button variant="outline" disabled={exportCsv.isPending} onClick={() => exportCsv.mutate()}>
                {exportCsv.isPending ? <Spinner data-icon="inline-start" /> : <DownloadIcon data-icon="inline-start" />}
                {t('customers.export')}
              </Button>
            )}
            {can('customer.create') && (
              <Button onClick={() => setCreating(true)}>
                <PlusIcon data-icon="inline-start" />
                {t('customers.new')}
              </Button>
            )}
          </>
        }
      />

      <div className="mb-3 flex flex-wrap items-start gap-2">
        <div className="flex w-full flex-col gap-1 sm:w-72">
          <InputGroup>
            <InputGroupAddon>
              <SearchIcon />
            </InputGroupAddon>
            <InputGroupInput
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('customers.searchPlaceholder')}
              aria-label={t('customers.searchPlaceholder')}
            />
          </InputGroup>
          {shortSearch && <p className="text-xs text-muted-foreground">{t('customers.searchHint', { count: MIN_SEARCH })}</p>}
        </div>
        <CustomerFilters
          query={query}
          onChange={(k: FilterKey, v) => update({ [k]: v })}
          onClear={clearFilters}
        />
        {/* Empty while a column title sorts the table some other way. */}
        <Select
          value={!query.dir && SORTS.some((s) => s === query.sort) ? query.sort : ''}
          onValueChange={(v) => v && update({ sort: v === 'newest' ? undefined : v, dir: undefined })}
        >
          <SelectTrigger className="w-auto" aria-label={t('customers.sortLabel')}>
            <SelectValue placeholder={t('customers.sortLabel')} />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {SORTS.map((s) => (
                <SelectItem key={s} value={s}>
                  {t(`customers.sort.${s}`)}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
        <Button
          variant="outline"
          size="icon"
          aria-label={t('common.refresh')}
          title={t('common.refresh')}
          disabled={list.isFetching}
          onClick={() => {
            void list.refetch()
            void count.refetch()
          }}
        >
          <RotateCwIcon className={list.isFetching ? 'animate-spin' : undefined} />
        </Button>
        <p className="ml-auto self-center text-sm text-muted-foreground" aria-live="polite">
          {count.data && t('customers.total', { count: count.data.count })}
        </p>
      </div>

      {filtered && (
        <ActiveCustomerFilters
          query={query}
          onChange={(k, v) => update({ [k]: v })}
          onClearSearch={clearSearch}
          onClear={() => {
            setSearch('')
            update({ q: undefined, ...Object.fromEntries(FILTER_KEYS.map((k) => [k, undefined])) })
          }}
        />
      )}

      {selected.size > 0 && <BulkBar ids={[...selected]} actions={actions} onDone={() => setSelection({ key, ids: new Set() })} />}

      {list.isPending ? (
        <RowsSkeleton rows={8} />
      ) : list.error && !list.items.length ? (
        <LoadError error={list.error} onRetry={() => void list.refetch()} />
      ) : !list.items.length ? (
        filtered ? (
          <ListEmpty icon={SearchXIcon} title={t('customers.noMatchesTitle')} description={t('customers.noMatchesDescription')} />
        ) : (
          <ListEmpty icon={UsersIcon} title={t('customers.emptyTitle')} description={t('customers.emptyDescription')} />
        )
      ) : (
        <>
          {isMobile ? <CustomerCards {...listProps} /> : <CustomerTable {...listProps} query={query} onQuery={update} />}
          <PageNav {...list} />
        </>
      )}

      {creating && <CustomerDialog onClose={() => setCreating(false)} />}
      {importing && <ImportDialog onClose={() => setImporting(false)} />}
    </div>
  )
}
