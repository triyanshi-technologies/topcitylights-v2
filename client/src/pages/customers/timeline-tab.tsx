import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { ParseKeys } from 'i18next'
import {
  ArrowRightLeftIcon,
  CalendarClockIcon,
  FilePenLineIcon,
  HistoryIcon,
  MapPinIcon,
  PencilIcon,
  PhoneIcon,
  PlusCircleIcon,
  StickyNoteIcon,
  Trash2Icon,
  UploadIcon,
  UsersIcon,
  type LucideIcon,
} from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { DateTimePicker } from '@/components/date-picker'
import { ListEmpty, LoadError, RowsSkeleton } from '@/components/list-states'
import { PageNav } from '@/components/page-nav'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Field, FieldLabel } from '@/components/ui/field'
import { Spinner } from '@/components/ui/spinner'
import { Textarea } from '@/components/ui/textarea'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { api } from '@/lib/api'
import { useCurrentUser } from '@/lib/auth'
import {
  customerKey,
  CUSTOMERS_KEY,
  NOTE_KINDS,
  useLookup,
  type Customer,
  type CustomerFields,
  type EventKind,
  type NoteKind,
  type TimelineEvent,
} from '@/lib/customers'
import { countryName, dayOf, formatDateTime, formatRelative, minuteOf } from '@/lib/format'
import { usePaged } from '@/lib/paged'
import { TONES, type Tone } from '@/lib/tone'
import { cn } from '@/lib/utils'

const KINDS: Record<EventKind, { icon: LucideIcon; tone: Tone; label: ParseKeys }> = {
  NOTE: { icon: StickyNoteIcon, tone: 'amber', label: 'customers.timeline.kinds.NOTE' },
  CALL: { icon: PhoneIcon, tone: 'teal', label: 'customers.timeline.kinds.CALL' },
  MEETING: { icon: UsersIcon, tone: 'violet', label: 'customers.timeline.kinds.MEETING' },
  VISIT: { icon: MapPinIcon, tone: 'rose', label: 'customers.timeline.kinds.VISIT' },
  CREATED: { icon: PlusCircleIcon, tone: 'green', label: 'customers.timeline.kinds.CREATED' },
  IMPORTED: { icon: UploadIcon, tone: 'green', label: 'customers.timeline.kinds.IMPORTED' },
  UPDATED: { icon: FilePenLineIcon, tone: 'blue', label: 'customers.timeline.kinds.UPDATED' },
  OWNER_CHANGED: { icon: ArrowRightLeftIcon, tone: 'blue', label: 'customers.timeline.kinds.OWNER_CHANGED' },
}
const isNote = (k: EventKind): k is NoteKind => (NOTE_KINDS as readonly string[]).includes(k)

const eventsKey = (id: string) => [...CUSTOMERS_KEY, 'events', id] as const

export function TimelineTab({ customer, canEdit }: { customer: Customer; canEdit: boolean }) {
  const { t } = useTranslation()
  const events = usePaged<TimelineEvent>(eventsKey(customer.id), `/customers/${customer.id}/events`)

  return (
    <div className="flex flex-col gap-4">
      {canEdit && <NoteComposer customerId={customer.id} />}
      <Card>
        <CardHeader>
          <CardTitle>{t('customers.timeline.title')}</CardTitle>
        </CardHeader>
        <CardContent>
          {events.isPending ? (
            <RowsSkeleton />
          ) : events.error && !events.items.length ? (
            <LoadError error={events.error} onRetry={() => void events.refetch()} />
          ) : !events.items.length ? (
            <ListEmpty icon={HistoryIcon} title={t('customers.timeline.emptyTitle')} />
          ) : (
            <>
              <ol className="relative flex flex-col gap-5 before:absolute before:top-2 before:bottom-2 before:left-4 before:w-px before:bg-border">
                {events.items.map((e) => (
                  <EventItem key={e.id} event={e} customerId={customer.id} canEdit={canEdit} />
                ))}
              </ol>
              <PageNav {...events} />
            </>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

function useRefresh(customerId: string) {
  const queryClient = useQueryClient()
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: eventsKey(customerId) }),
      // Notes bump the customer's last activity.
      queryClient.invalidateQueries({ queryKey: customerKey(customerId) }),
      queryClient.invalidateQueries({ queryKey: [...CUSTOMERS_KEY, 'list'] }),
    ])
}

function NoteComposer({ customerId }: { customerId: string }) {
  const { t } = useTranslation()
  const refresh = useRefresh(customerId)
  const [kind, setKind] = useState<NoteKind>('NOTE')
  const [body, setBody] = useState('')
  const [at, setAt] = useState('')
  // Notes are never in the future (the server refuses them).
  const pickAt = (value: string) => {
    const now = minuteOf(new Date())
    setAt(value > now ? now : value)
  }

  const add = useMutation({
    mutationFn: () => api.post(`/customers/${customerId}/notes`, { kind, body: body.trim(), ...(at && { at: new Date(at).toISOString() }) }),
    onSuccess: async () => {
      setBody('')
      setAt('')
      toast.success(t('customers.timeline.added'))
      await refresh()
    },
  })

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('customers.timeline.addTitle')}</CardTitle>
      </CardHeader>
      <CardContent>
        <form
          noValidate
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault()
            if (body.trim()) add.mutate()
          }}
        >
          <ToggleGroup
            type="single"
            variant="outline"
            value={kind}
            onValueChange={(v) => v && setKind(v as NoteKind)}
            aria-label={t('customers.timeline.kindLabel')}
            className="flex-wrap"
          >
            {NOTE_KINDS.map((k) => {
              const Icon = KINDS[k].icon
              return (
                <ToggleGroupItem key={k} value={k}>
                  <Icon />
                  {t(KINDS[k].label)}
                </ToggleGroupItem>
              )
            })}
          </ToggleGroup>
          <Field>
            <FieldLabel htmlFor="note-body" className="sr-only">
              {t('customers.timeline.body')}
            </FieldLabel>
            <Textarea
              id="note-body"
              rows={3}
              maxLength={5000}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder={t('customers.timeline.bodyPlaceholder')}
            />
          </Field>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <Field className="w-auto">
              <FieldLabel htmlFor="note-at" className="text-xs font-normal text-muted-foreground">
                <CalendarClockIcon className="size-3.5" aria-hidden />
                {t('customers.timeline.when')}
              </FieldLabel>
              <DateTimePicker id="note-at" max={dayOf(new Date())} value={at} onChange={pickAt} className="w-60" />
            </Field>
            <Button type="submit" disabled={!body.trim() || add.isPending}>
              {add.isPending && <Spinner data-icon="inline-start" />}
              {t('customers.timeline.add')}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  )
}

function EventItem({ event: e, customerId, canEdit }: { event: TimelineEvent; customerId: string; canEdit: boolean }) {
  const { t } = useTranslation()
  const me = useCurrentUser()
  const refresh = useRefresh(customerId)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(e.body ?? '')
  const { icon: Icon, tone, label } = KINDS[e.kind] ?? KINDS.UPDATED
  const mine = canEdit && isNote(e.kind) && e.actor?.id === me.id

  const save = useMutation({
    mutationFn: () => api.patch(`/customers/${customerId}/notes/${e.id}`, { body: draft.trim() }),
    onSuccess: async () => {
      setEditing(false)
      await refresh()
    },
  })
  const remove = useMutation({
    mutationFn: () => api.delete(`/customers/${customerId}/notes/${e.id}`),
    onSuccess: async () => {
      toast.success(t('customers.timeline.removed'))
      await refresh()
    },
  })

  return (
    <li className="relative flex gap-3">
      <span className={cn('z-[1] flex size-8 shrink-0 items-center justify-center rounded-full border', TONES[tone].soft, TONES[tone].icon)}>
        <Icon className="size-4" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1 pt-1">
        <div className="flex flex-wrap items-baseline gap-x-2 text-sm">
          <span className="font-medium">{t(label)}</span>
          <span className="text-muted-foreground">{e.actor?.name ?? t('customers.timeline.system')}</span>
          <time dateTime={e.at} title={formatDateTime(e.at)} className="text-xs text-muted-foreground">
            {formatRelative(e.at)}
          </time>
          {mine && !editing && (
            <span className="ml-auto flex gap-1">
              <Button variant="ghost" size="icon-xs" aria-label={t('common.edit')} title={t('common.edit')} onClick={() => setEditing(true)}>
                <PencilIcon />
              </Button>
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label={t('common.delete')}
                title={t('common.delete')}
                disabled={remove.isPending}
                onClick={() => remove.mutate()}
              >
                <Trash2Icon />
              </Button>
            </span>
          )}
        </div>

        {editing ? (
          <div className="flex flex-col gap-2">
            <Textarea rows={3} maxLength={5000} value={draft} onChange={(ev) => setDraft(ev.target.value)} aria-label={t('customers.timeline.body')} />
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="outline" onClick={() => setEditing(false)}>
                {t('common.cancel')}
              </Button>
              <Button size="sm" disabled={!draft.trim() || save.isPending} onClick={() => save.mutate()}>
                {save.isPending && <Spinner data-icon="inline-start" />}
                {t('common.save')}
              </Button>
            </div>
          </div>
        ) : e.body ? (
          <p className="text-sm whitespace-pre-wrap">{e.body}</p>
        ) : (
          <EventDetails event={e} />
        )}
      </div>
    </li>
  )
}

const FIELD_LABELS: Record<keyof CustomerFields, ParseKeys> = {
  name: 'customers.fields.name',
  typeId: 'customers.fields.type',
  sourceId: 'customers.fields.source',
  gradeId: 'customers.fields.grade',
  businessTypeId: 'customers.fields.businessType',
  countryCode: 'customers.fields.country',
  email: 'customers.fields.email',
  phone: 'customers.fields.phone',
  fax: 'customers.fields.fax',
  website: 'customers.fields.website',
  address: 'customers.fields.address',
  city: 'customers.fields.city',
  state: 'customers.fields.state',
  postalCode: 'customers.fields.postalCode',
  bankName: 'customers.fields.bankName',
  bankAccount: 'customers.fields.bankAccount',
  notes: 'customers.fields.notes',
}

/** What changed: fields (dropdown ids shown as names), contacts or products. */
function EventDetails({ event: e }: { event: TimelineEvent }) {
  const { t } = useTranslation()
  const lookups = {
    typeId: useLookup('type').data,
    sourceId: useLookup('source').data,
    gradeId: useLookup('grade').data,
    businessTypeId: useLookup('business-type').data,
  }
  const show = (field: keyof CustomerFields, v: unknown) => {
    if (v === null || v === undefined || v === '') return <span className="text-muted-foreground">{t('customers.timeline.empty')}</span>
    if (field === 'countryCode') return countryName(String(v))
    if (field in lookups)
      // An inactive value is no longer in the list: say so rather than show an id.
      return lookups[field as keyof typeof lookups]?.find((x) => x.id === v)?.name ?? t('customers.timeline.retiredValue')
    return String(v)
  }

  const m = e.meta
  if (m?.contact) return <p className="text-sm text-muted-foreground">{t(`customers.timeline.contact.${m.contact.action}`, { name: m.contact.name })}</p>
  if (m?.product) return <p className="text-sm text-muted-foreground">{t(`customers.timeline.product.${m.product.action}`, { name: m.product.name })}</p>
  if (m?.changes?.length)
    return (
      <ul className="flex flex-col gap-0.5 text-sm">
        {m.changes.map((c) => (
          <li key={c.field} className="break-words">
            <span className="text-muted-foreground">
              {t('customers.timeline.fieldLabel', { field: FIELD_LABELS[c.field] ? t(FIELD_LABELS[c.field]) : c.field })}
            </span>
            {c.field === 'notes' ? t('customers.timeline.notesChanged') : (
              <>
                <span className="line-through decoration-muted-foreground/60">{show(c.field, c.from)}</span>
                {' → '}
                {show(c.field, c.to)}
              </>
            )}
          </li>
        ))}
      </ul>
    )
  return null
}
