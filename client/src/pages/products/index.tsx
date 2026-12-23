import { PackageIcon, PlusIcon, SearchIcon, SearchXIcon } from 'lucide-react'
import { useDeferredValue, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useSearchParams } from 'react-router'
import { FilterChips } from '@/components/filter-chips'
import { ListEmpty, LoadError, RowsSkeleton } from '@/components/list-states'
import { PageHeader } from '@/components/page-header'
import { PageNav } from '@/components/page-nav'
import { Button } from '@/components/ui/button'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { useIsMobile } from '@/hooks/use-mobile'
import { useCan } from '@/lib/auth'
import { qs } from '@/lib/format'
import { usePaged } from '@/lib/paged'
import { PRODUCT_SORTS, PRODUCT_STATUSES, PRODUCTS_KEY, type ProductDetail } from '@/lib/products'
import { ProductDialog } from './product-dialog'
import { ProductCards, ProductTable } from './product-list'

/** The catalog. Search and the active filter live in the URL. Anyone signed in may browse it. */
export default function ProductsPage() {
  const { t } = useTranslation()
  const can = useCan()
  const isMobile = useIsMobile()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const status = PRODUCT_STATUSES.find((s) => s === params.get('status')) ?? 'active'
  const sort = PRODUCT_SORTS.find((s) => s === params.get('sort')) ?? 'name'
  const dir = (['asc', 'desc'] as const).find((d) => d === params.get('dir'))
  const [search, setSearch] = useState(params.get('q') ?? '')
  // Typing filters as it goes; the URL keeps the last search for reloads and links.
  const q = useDeferredValue(search.trim())
  const [creating, setCreating] = useState(false)

  /** One URL change; empty values are removed. */
  const update = (changes: Record<string, string | undefined>) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        for (const [k, v] of Object.entries(changes)) {
          if (v) next.set(k, v)
          else next.delete(k)
        }
        next.delete('page')
        return next
      },
      { replace: true },
    )

  const list = usePaged<ProductDetail>(
    [...PRODUCTS_KEY, 'list'],
    `/products${qs({ q, active: status === 'all' ? undefined : status === 'active', sort, dir })}`,
    { inUrl: true },
  )

  return (
    <div className="flex flex-col">
      <PageHeader
        title={t('products.title')}
        description={t('products.description')}
        actions={
          can('product.manage') && (
            <Button onClick={() => setCreating(true)}>
              <PlusIcon data-icon="inline-start" />
              {t('products.new')}
            </Button>
          )
        }
      />

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <InputGroup className="w-full sm:w-72">
          <InputGroupAddon>
            <SearchIcon />
          </InputGroupAddon>
          <InputGroupInput
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
              update({ q: e.target.value.trim() || undefined })
            }}
            placeholder={t('products.searchPlaceholder')}
            aria-label={t('products.searchPlaceholder')}
          />
        </InputGroup>
        <ToggleGroup
          type="single"
          variant="outline"
          value={status}
          onValueChange={(v) => v && update({ status: v === 'active' ? undefined : v })}
          aria-label={t('products.statusLabel')}
        >
          {PRODUCT_STATUSES.map((s) => (
            <ToggleGroupItem key={s} value={s}>
              {t(`products.status.${s}`)}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>

      {/* "Active" is the usual view and "All" hides nothing: only "Inactive" counts as a filter. */}
      <FilterChips
        chips={[
          ...(q ? [{ key: 'q', label: t('common.search'), value: q, onRemove: () => { setSearch(''); update({ q: undefined }) } }] : []),
          ...(status === 'inactive'
            ? [{ key: 'status', label: t('products.fields.status'), value: t('products.status.inactive'), onRemove: () => update({ status: undefined }) }]
            : []),
        ]}
        onClear={() => {
          setSearch('')
          update({ q: undefined, status: undefined })
        }}
      />

      {list.isPending ? (
        <RowsSkeleton rows={8} />
      ) : list.error && !list.items.length ? (
        <LoadError error={list.error} onRetry={() => void list.refetch()} />
      ) : !list.items.length ? (
        q ? (
          <ListEmpty icon={SearchXIcon} title={t('products.noMatchesTitle')} description={t('products.noMatchesDescription')} />
        ) : (
          <ListEmpty icon={PackageIcon} title={t('products.emptyTitle')} description={can('product.manage') ? t('products.emptyDescription') : undefined} />
        )
      ) : (
        <>
          {isMobile ? <ProductCards items={list.items} /> : <ProductTable items={list.items} sort={sort} dir={dir} onQuery={update} />}
          <PageNav {...list} />
        </>
      )}

      {creating && <ProductDialog onClose={() => setCreating(false)} onSaved={(p) => void navigate(`/products/${p.id}`)} />}
    </div>
  )
}

