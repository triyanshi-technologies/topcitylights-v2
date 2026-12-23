import { FilterIcon, XIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'

export interface FilterChip {
  key: string
  label: string
  /** Undefined while its name is still loading. */
  value: string | undefined
  onRemove: () => void
}

/** Above a list: every filter that narrows it, each with its own remove button, and one to clear them all. */
export function FilterChips({ chips, onClear }: { chips: FilterChip[]; onClear: () => void }) {
  const { t } = useTranslation()
  if (!chips.length) return null
  return (
    <div role="group" aria-label={t('common.activeFilters')} className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-tone-blue-line bg-tone-blue px-3 py-2">
      <span className="flex items-center gap-1.5 text-sm font-medium text-tone-blue-fg">
        <FilterIcon className="size-4" />
        {t('common.activeFilters')}
      </span>
      {chips.map((c) => (
        <Button
          key={c.key}
          variant="outline"
          size="sm"
          className="max-w-full"
          aria-label={t('common.removeFilter', { name: `${c.label}: ${c.value ?? ''}` })}
          title={t('common.removeFilter', { name: c.label })}
          onClick={c.onRemove}
        >
          <span className="truncate">
            <span className="font-normal text-muted-foreground">{c.label}:</span> {c.value ?? '…'}
          </span>
          <XIcon data-icon="inline-end" />
        </Button>
      ))}
      <Button variant="outline" size="sm" className="ml-auto border-tone-rose-line text-tone-rose-fg hover:bg-tone-rose hover:text-tone-rose-fg" onClick={onClear}>
        <XIcon data-icon="inline-start" />
        {t('common.clearFilters')}
      </Button>
    </div>
  )
}
