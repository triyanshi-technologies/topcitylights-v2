import { CalendarIcon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { enUS, zhCN } from 'react-day-picker/locale'
import { Button } from '@/components/ui/button'
import { Calendar } from '@/components/ui/calendar'
import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { dayOf, formatDate, formatDateTime, minuteOf } from '@/lib/format'
import { cn } from '@/lib/utils'

interface Limits {
  /** Last day that can be picked: `YYYY-MM-DD`, or longer (the time is ignored). The past is never limited. */
  max?: string
}
interface PickerProps extends Limits {
  id?: string
  /** '' when empty. */
  value: string
  onChange: (value: string) => void
  className?: string
}

const FIRST_YEAR = 1900
const YEARS_AHEAD = 5

const toDate = (value: string | undefined) => (value ? new Date(`${value.slice(0, 10)}T00:00`) : undefined)

function DayCalendar({ value, onChange, max }: Limits & { value: string; onChange: (day: string) => void }) {
  const { i18n } = useTranslation()
  const after = toDate(max)
  return (
    <Calendar
      mode="single"
      required
      autoFocus
      locale={i18n.resolvedLanguage === 'zh' ? zhCN : enUS}
      selected={toDate(value)}
      captionLayout="dropdown"
      startMonth={new Date(FIRST_YEAR, 0)}
      endMonth={after ?? new Date(new Date().getFullYear() + YEARS_AHEAD, 11)}
      defaultMonth={toDate(value) ?? after}
      disabled={after && { after }}
      onSelect={(d) => onChange(dayOf(d))}
    />
  )
}

/** A calendar with a time under it. The value is local time, `YYYY-MM-DDTHH:mm`. */
export function DateTimeCalendar({ id, value, onChange, ...limits }: PickerProps) {
  const { t } = useTranslation()
  const time = (value || minuteOf(new Date())).slice(11)
  return (
    <>
      <DayCalendar value={value} onChange={(day) => onChange(`${day}T${time}`)} {...limits} />
      <Field orientation="horizontal" className="px-2 pb-1">
        <FieldLabel htmlFor={`${id}-time`}>{t('common.time')}</FieldLabel>
        <Input
          id={`${id}-time`}
          type="time"
          className="w-auto"
          value={value.slice(11)}
          disabled={!value}
          onChange={(e) => e.target.value && onChange(`${value.slice(0, 10)}T${e.target.value}`)}
        />
      </Field>
    </>
  )
}

function Picker({
  id,
  value,
  label,
  onClear,
  className,
  children,
}: {
  id?: string
  value: string
  label: string
  onClear: () => void
  className?: string
  children: (close: () => void) => React.ReactNode
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button id={id} type="button" variant="outline" className={cn('w-full justify-between font-normal', !value && 'text-muted-foreground', className)}>
          <span className="truncate">{value ? label : t('common.pickDate')}</span>
          <CalendarIcon data-icon="inline-end" className="opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent aria-labelledby={id} align="start" className="w-auto gap-1 p-1">
        {children(() => setOpen(false))}
        {value && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              onClear()
              setOpen(false)
            }}
          >
            {t('common.clear')}
          </Button>
        )}
      </PopoverContent>
    </Popover>
  )
}

/** A day, `YYYY-MM-DD`. Picking one closes the calendar. */
export function DatePicker({ id, value, onChange, className, ...limits }: PickerProps) {
  return (
    <Picker id={id} value={value} label={formatDate(toDate(value))} onClear={() => onChange('')} className={className}>
      {(close) => (
        <DayCalendar
          value={value}
          onChange={(day) => {
            onChange(day)
            close()
          }}
          {...limits}
        />
      )}
    </Picker>
  )
}

/** A day and time, `YYYY-MM-DDTHH:mm`. Stays open, for the time. */
export function DateTimePicker({ id, value, onChange, className, ...limits }: PickerProps) {
  return (
    <Picker id={id} value={value} label={formatDateTime(value)} onClear={() => onChange('')} className={className}>
      {() => <DateTimeCalendar id={id} value={value} onChange={onChange} {...limits} />}
    </Picker>
  )
}
