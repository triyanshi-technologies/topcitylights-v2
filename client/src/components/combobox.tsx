import { CheckIcon, ChevronsUpDownIcon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { matchScore } from '@/lib/search'
import { cn } from '@/lib/utils'

export interface ComboboxOption {
  value: string
  label: string
  /** Extra text that search also matches (e.g. a country code or an email). */
  keywords?: string[]
}

/** A select with search, for lists too long to scroll (countries, users). */
export function Combobox({
  id,
  'aria-label': label,
  options,
  value,
  onChange,
  placeholder,
  disabled,
  className,
}: {
  id?: string
  /** The name, when there is no label for `id`. The chosen value is added to it. */
  'aria-label'?: string
  options: ComboboxOption[]
  value: string | undefined
  onChange: (value: string | undefined) => void
  placeholder: string
  disabled?: boolean
  className?: string
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const selected = options.find((o) => o.value === value)

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-label={label && `${label}: ${selected?.label ?? placeholder}`}
          disabled={disabled}
          className={cn('w-full justify-between font-normal', !selected && 'text-muted-foreground', className)}
        >
          <span className="truncate">{selected?.label ?? placeholder}</span>
          <ChevronsUpDownIcon data-icon="inline-end" className="opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent aria-labelledby={id} className="w-(--radix-popover-trigger-width) min-w-56 p-0" align="start">
        <Command filter={(_value, search, keywords) => matchScore(search, keywords?.[0] ?? '', keywords?.slice(1))}>
          <CommandInput placeholder={t('common.search')} />
          <CommandList>
            <CommandEmpty>{t('common.noMatches')}</CommandEmpty>
            <CommandGroup>
              {options.map((o) => (
                <CommandItem
                  key={o.value}
                  value={o.value}
                  keywords={[o.label, ...(o.keywords ?? [])]}
                  onSelect={() => {
                    onChange(o.value === value ? undefined : o.value)
                    setOpen(false)
                  }}
                >
                  <span className="truncate">{o.label}</span>
                  <CheckIcon className={cn('ml-auto', o.value === value ? 'opacity-100' : 'opacity-0')} />
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
