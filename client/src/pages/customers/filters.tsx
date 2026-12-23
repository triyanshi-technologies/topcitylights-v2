import type { ParseKeys } from 'i18next'
import { FilterIcon, XIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Combobox } from '@/components/combobox'
import { DatePicker } from '@/components/date-picker'
import { FilterChips, type FilterChip } from '@/components/filter-chips'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Popover, PopoverContent, PopoverHeader, PopoverTitle, PopoverTrigger } from '@/components/ui/popover'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useCan } from '@/lib/auth'
import { MIN_SEARCH, useActiveUsers, useLookup, type CustomerQuery, type FilterKey, type LookupSlug } from '@/lib/customers'
import { countryName, formatDate } from '@/lib/format'

/** Radix Select can't hold an empty value; this stands for "any". */
const ANY = '__any'

const LISTS: { key: 'typeId' | 'sourceId' | 'gradeId' | 'businessTypeId'; list: LookupSlug; label: ParseKeys }[] = [
  { key: 'typeId', list: 'type', label: 'customers.fields.type' },
  { key: 'sourceId', list: 'source', label: 'customers.fields.source' },
  { key: 'gradeId', list: 'grade', label: 'customers.fields.grade' },
  { key: 'businessTypeId', list: 'business-type', label: 'customers.fields.businessType' },
]

export function CustomerFilters({
  query,
  onChange,
  onClear,
}: {
  query: CustomerQuery
  onChange: (key: FilterKey, value: string | undefined) => void
  onClear: () => void
}) {
  const { t } = useTranslation()
  const can = useCan()
  const active = Object.keys(query.filters).length
  // Other users can't be listed without user.manage (server).
  const showOwner = can('user.manage')

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant={active > 0 ? 'default' : 'outline'}>
          <FilterIcon data-icon="inline-start" />
          {t('customers.filters')}
          {active > 0 && <Badge variant="secondary" className="ml-0.5 h-4 min-w-4 px-1">{active}</Badge>}
        </Button>
      </PopoverTrigger>
      <PopoverContent aria-label={t('customers.filtersTitle')} align="start" className="w-[min(36rem,calc(100vw-2rem))]">
        <PopoverHeader className="flex-row items-center justify-between">
          <PopoverTitle>{t('customers.filtersTitle')}</PopoverTitle>
          {active > 0 && (
            <Button variant="ghost" size="sm" onClick={onClear}>
              <XIcon data-icon="inline-start" />
              {t('customers.clearFilters')}
            </Button>
          )}
        </PopoverHeader>
        <FieldGroup className="grid gap-3 sm:grid-cols-2">
          {LISTS.map((f) => (
            <LookupFilter key={f.key} list={f.list} label={f.label} value={query.filters[f.key]} onChange={(v) => onChange(f.key, v)} />
          ))}
          <CountryFilter value={query.filters.countryCode} onChange={(v) => onChange('countryCode', v)} />
          {showOwner && <OwnerFilter value={query.filters.ownerId} onChange={(v) => onChange('ownerId', v)} />}
          <Field>
            <FieldLabel htmlFor="createdFrom">{t('customers.createdFrom')}</FieldLabel>
            <DatePicker
              id="createdFrom"
              value={query.filters.createdFrom ?? ''}
              onChange={(v) => onChange('createdFrom', v || undefined)}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="createdTo">{t('customers.createdTo')}</FieldLabel>
            <DatePicker
              id="createdTo"
              value={query.filters.createdTo ?? ''}
              onChange={(v) => onChange('createdTo', v || undefined)}
            />
          </Field>
        </FieldGroup>
      </PopoverContent>
    </Popover>
  )
}

/** The search and filters that narrow the list now, by name. */
export function ActiveCustomerFilters({
  query,
  onChange,
  onClearSearch,
  onClear,
}: {
  query: CustomerQuery
  onChange: (key: FilterKey, value: undefined) => void
  onClearSearch: () => void
  onClear: () => void
}) {
  const { t } = useTranslation()
  const users = useActiveUsers(useCan()('user.manage') && !!query.filters.ownerId)
  const lookups = {
    typeId: useLookup('type').data,
    sourceId: useLookup('source').data,
    gradeId: useLookup('grade').data,
    businessTypeId: useLookup('business-type').data,
  }
  const f = query.filters
  const chip = (key: FilterKey, label: ParseKeys, value: string | undefined): FilterChip[] =>
    f[key] ? [{ key, label: t(label), value, onRemove: () => onChange(key, undefined) }] : []
  const day = (v: string | undefined) => v && formatDate(`${v}T00:00`)
  const owner = users.data?.find((u) => u.id === f.ownerId)
  const chips: FilterChip[] = [
    ...(query.q.trim().length >= MIN_SEARCH
      ? [{ key: 'q', label: t('common.search'), value: query.q.trim(), onRemove: onClearSearch }]
      : []),
    ...LISTS.flatMap((l) => chip(l.key, l.label, lookups[l.key]?.find((v) => v.id === f[l.key])?.name)),
    ...chip('countryCode', 'customers.fields.country', f.countryCode && countryName(f.countryCode)),
    ...chip('ownerId', 'customers.fields.owner', owner && (owner.name || owner.email)),
    ...chip('createdFrom', 'customers.createdFrom', day(f.createdFrom)),
    ...chip('createdTo', 'customers.createdTo', day(f.createdTo)),
  ]
  return <FilterChips chips={chips} onClear={onClear} />
}

function LookupFilter({
  list,
  label,
  value,
  onChange,
}: {
  list: LookupSlug
  label: ParseKeys
  value: string | undefined
  onChange: (value: string | undefined) => void
}) {
  const { t } = useTranslation()
  const values = useLookup(list)
  const id = `filter-${list}`
  return (
    <Field>
      <FieldLabel htmlFor={id}>{t(label)}</FieldLabel>
      <Select value={value ?? ANY} onValueChange={(v) => onChange(v === ANY ? undefined : v)}>
        <SelectTrigger id={id} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            <SelectItem value={ANY}>{t('customers.any')}</SelectItem>
            {values.data?.map((v) => (
              <SelectItem key={v.id} value={v.id}>
                {v.name}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </Field>
  )
}

function CountryFilter({ value, onChange }: { value: string | undefined; onChange: (v: string | undefined) => void }) {
  const { t } = useTranslation()
  const countries = useLookup('country')
  const options = (countries.data ?? [])
    .filter((c) => c.code)
    .map((c) => ({ value: c.code!, label: countryName(c.code), keywords: [c.code!, c.name] }))
    .sort((a, b) => a.label.localeCompare(b.label))
  return (
    <Field>
      <FieldLabel htmlFor="filter-country">{t('customers.fields.country')}</FieldLabel>
      <Combobox id="filter-country" options={options} value={value} onChange={onChange} placeholder={t('customers.any')} />
    </Field>
  )
}

function OwnerFilter({ value, onChange }: { value: string | undefined; onChange: (v: string | undefined) => void }) {
  const { t } = useTranslation()
  const users = useActiveUsers(true)
  const options = (users.data ?? []).map((u) => ({ value: u.id, label: u.name || u.email, keywords: [u.email] }))
  return (
    <Field>
      <FieldLabel htmlFor="filter-owner">{t('customers.fields.owner')}</FieldLabel>
      <Combobox id="filter-owner" options={options} value={value} onChange={onChange} placeholder={t('customers.any')} />
    </Field>
  )
}
