import { ArrowDownIcon, ArrowUpIcon, ChevronsUpDownIcon, FilterIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { TableHead } from '@/components/ui/table'
import { cn } from '@/lib/utils'

export type SortDir = 'asc' | 'desc'

/** A table column whose title opens a menu: sort by it and, with `filter`, show only one of its values. */
export function ColumnHeader({
  label,
  dir,
  onSort,
  filter,
  className,
}: {
  label: string
  /** Set while the table is sorted by this column. */
  dir: SortDir | undefined
  onSort: (dir: SortDir) => void
  filter?: { value: string; active: boolean; options: { value: string; label: string }[]; onChange: (value: string) => void }
  className?: string
}) {
  const { t } = useTranslation()
  const SortIcon = dir === 'asc' ? ArrowUpIcon : dir === 'desc' ? ArrowDownIcon : ChevronsUpDownIcon
  return (
    <TableHead className={className} aria-sort={dir === 'asc' ? 'ascending' : dir === 'desc' ? 'descending' : undefined}>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="sm" className={cn('-ml-2.5 text-sm hover:bg-foreground/10 aria-expanded:bg-foreground/10', filter?.active && 'bg-primary text-primary-foreground hover:bg-primary-hover hover:text-primary-foreground aria-expanded:bg-primary-hover aria-expanded:text-primary-foreground')}>
            {label}
            {filter?.active && <FilterIcon data-icon="inline-end" />}
            <SortIcon data-icon="inline-end" className={cn(!dir ? 'opacity-50' : !filter?.active && 'text-primary')} />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="max-h-80 w-auto min-w-44">
          <DropdownMenuRadioGroup value={dir ?? ''} onValueChange={(v) => onSort(v as SortDir)}>
            <DropdownMenuRadioItem value="asc">
              <ArrowUpIcon />
              {t('common.sortAsc')}
            </DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="desc">
              <ArrowDownIcon />
              {t('common.sortDesc')}
            </DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
          {filter && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                <DropdownMenuLabel>{t('common.show')}</DropdownMenuLabel>
                <DropdownMenuRadioGroup value={filter.value} onValueChange={filter.onChange}>
                  {filter.options.map((o) => (
                    <DropdownMenuRadioItem key={o.value} value={o.value}>
                      {o.label}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuGroup>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </TableHead>
  )
}
