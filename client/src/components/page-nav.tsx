import { useTranslation } from 'react-i18next'
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from '@/components/ui/pagination'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { pageNumbers } from '@/lib/page-numbers'
import { PAGE_SIZES, type Paging } from '@/lib/paged'
import { cn } from '@/lib/utils'

/** Previous, page numbers, next. */
export function PageLinks({ page, pages, setPage, className }: Pick<Paging, 'page' | 'pages' | 'setPage'> & { className?: string }) {
  const { t } = useTranslation()
  const link = (n: number) => ({
    href: '#',
    onClick: (e: React.MouseEvent) => {
      e.preventDefault()
      if (n >= 1 && n <= pages && n !== page) setPage(n)
    },
  })
  const off = (disabled: boolean) => (disabled ? { 'aria-disabled': true, tabIndex: -1, className: 'pointer-events-none opacity-50' } : {})

  return (
    <Pagination aria-label={t('common.pages')} className={cn('mx-0 w-auto', className)}>
      <PaginationContent>
        <PaginationItem>
          <PaginationPrevious text={t('common.previous')} aria-label={t('common.previousPage')} {...link(page - 1)} {...off(page <= 1)} />
        </PaginationItem>
        {pageNumbers(page, pages).map((n, i) => (
          <PaginationItem key={n === 'gap' ? `gap-${i}` : n}>
            {n === 'gap' ? (
              <PaginationEllipsis />
            ) : (
              <PaginationLink isActive={n === page} aria-label={t('common.pageNumber', { page: n })} {...link(n)}>
                {n}
              </PaginationLink>
            )}
          </PaginationItem>
        ))}
        <PaginationItem>
          <PaginationNext text={t('common.next')} aria-label={t('common.nextPage')} {...link(page + 1)} {...off(page >= pages)} />
        </PaginationItem>
      </PaginationContent>
    </Pagination>
  )
}

/** Under a list from usePaged: which rows these are, rows per page, and the pages. Nothing when even the shortest page holds them all. */
export function PageNav({ page, pages, limit, total, setPage, setLimit, className }: Paging & { className?: string }) {
  const { t } = useTranslation()
  if (total <= PAGE_SIZES[0]) return null
  return (
    <div className={cn('flex flex-wrap items-center justify-center gap-x-4 gap-y-2 pt-3 sm:justify-between', className)}>
      <p className="text-sm text-muted-foreground tabular-nums" aria-live="polite">
        {t('common.pageRange', { from: (page - 1) * limit + 1, to: Math.min(page * limit, total), total })}
      </p>
      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <span aria-hidden>{t('common.rowsPerPage')}</span>
          <Select value={String(limit)} onValueChange={(v) => setLimit(Number(v))}>
            <SelectTrigger size="sm" className="w-auto" aria-label={t('common.rowsPerPage')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="min-w-20">
              <SelectGroup>
                {PAGE_SIZES.map((s) => (
                  <SelectItem key={s} value={String(s)}>
                    {s}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </div>
        {pages > 1 && <PageLinks page={page} pages={pages} setPage={setPage} />}
      </div>
    </div>
  )
}
