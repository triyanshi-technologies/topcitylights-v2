import { PackageIcon, PlusIcon, SearchIcon, SearchXIcon } from 'lucide-react'
import { useDeferredValue, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { ListEmpty, LoadError, LoadMore, RowsSkeleton } from '@/components/list-states'
import { PageHeader } from '@/components/page-header'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { useCan } from '@/lib/auth'
import { qs } from '@/lib/format'
import { usePaged } from '@/lib/paged'
import { ProductThumb } from '@/components/product-thumb'
import { PRODUCTS_KEY, type Product } from '@/lib/products'
import { ProductDialog } from './product-dialog'

const STATUSES = ['active', 'inactive', 'all'] as const
type Status = (typeof STATUSES)[number]

/** The catalog. Search and the active filter live in the URL. Anyone signed in may browse it. */
export default function ProductsPage() {
  const { t } = useTranslation()
  const can = useCan()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const status: Status = STATUSES.find((s) => s === params.get('status')) ?? 'active'
  const [search, setSearch] = useState(params.get('q') ?? '')
  // Typing filters as it goes; the URL keeps the last search for reloads and links.
  const q = useDeferredValue(search.trim())
  const [creating, setCreating] = useState(false)

  const set = (key: string, value: string | undefined) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        if (value) next.set(key, value)
        else next.delete(key)
        return next
      },
      { replace: true },
    )

  const list = usePaged<Product>(
    [...PRODUCTS_KEY, 'list'],
    `/products${qs({ q, active: status === 'all' ? undefined : status === 'active', limit: 24 })}`,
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
              set('q', e.target.value.trim() || undefined)
            }}
            placeholder={t('products.searchPlaceholder')}
            aria-label={t('products.searchPlaceholder')}
          />
        </InputGroup>
        <ToggleGroup
          type="single"
          variant="outline"
          value={status}
          onValueChange={(v) => v && set('status', v === 'active' ? undefined : v)}
          aria-label={t('products.statusLabel')}
        >
          {STATUSES.map((s) => (
            <ToggleGroupItem key={s} value={s}>
              {t(`products.status.${s}`)}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>

      {list.isPending ? (
        <RowsSkeleton rows={6} />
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
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {list.items.map((p) => (
              <li key={p.id}>
                <Link
                  to={`/products/${p.id}`}
                  className="flex h-full gap-3 rounded-lg border p-3 transition-colors outline-none hover:border-primary/40 hover:bg-primary-bg focus-visible:ring-2 focus-visible:ring-ring"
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
          <LoadMore {...list} />
        </>
      )}

      {creating && <ProductDialog onClose={() => setCreating(false)} onSaved={(p) => void navigate(`/products/${p.id}`)} />}
    </div>
  )
}

