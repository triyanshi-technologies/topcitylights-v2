import { ChevronDownIcon, ChevronRightIcon, FileClockIcon, LockIcon, XIcon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router'
import { Combobox } from '@/components/combobox'
import { DatePicker } from '@/components/date-picker'
import { ListEmpty, LoadError, RowsSkeleton } from '@/components/list-states'
import { PageHeader } from '@/components/page-header'
import { PageNav } from '@/components/page-nav'
import { Button } from '@/components/ui/button'
import { Field, FieldLabel } from '@/components/ui/field'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useCan } from '@/lib/auth'
import { dayToIso, formatDateTime, qs } from '@/lib/format'
import { usePaged } from '@/lib/paged'
import { visibleFields, type AuditEntry } from '@/lib/audit'
import { useAuditText } from '@/lib/use-audit-text'
import { useUsers } from '@/lib/team'
import { cn } from '@/lib/utils'

/** The record types and events people filter by most. */
const ENTITIES = [
  'customers', 'customer_contacts', 'customer_products', 'products', 'users', 'roles',
  'lookup_values', 'company_settings', 'number_series', 'drive_connection',
] as const
const ACTIONS = ['INSERT', 'UPDATE', 'DELETE', 'auth.login', 'auth.login_failed', 'auth.logout', 'customer.imported', 'customer.exported'] as const
const ANY = '__any'
const FILTERS = ['action', 'entity', 'actorId', 'from', 'to'] as const

/** `/audit`: every data change and security event, newest first. Filters live in the URL. */
export default function AuditPage() {
  const { t } = useTranslation()
  const can = useCan()
  const [params, setParams] = useSearchParams()
  const users = useUsers(can('user.manage'))
  const text = useAuditText()
  const f = Object.fromEntries(FILTERS.map((k) => [k, params.get(k) ?? ''])) as Record<(typeof FILTERS)[number], string>
  const set = (k: string, v: string | undefined) =>
    setParams((prev) => {
      const next = new URLSearchParams(prev)
      if (v) next.set(k, v)
      else next.delete(k)
      // A range the wrong way round finds nothing: the date just picked wins.
      if ((next.get('from') ?? '') > (next.get('to') ?? '9')) next.delete(k === 'from' ? 'to' : 'from')
      next.delete('page')
      return next
    })

  const list = usePaged<AuditEntry>(
    ['audit'],
    `/audit-logs${qs({
      action: f.action,
      entity: f.entity,
      actorId: f.actorId,
      from: f.from && dayToIso(f.from),
      to: f.to && dayToIso(f.to, true),
    })}`,
    { limit: 50, enabled: can('audit.view'), inUrl: true },
  )

  if (!can('audit.view')) return <ListEmpty icon={LockIcon} title={t('audit.noAccessTitle')} description={t('audit.noAccessDescription')} />

  const filtered = FILTERS.some((k) => f[k])

  return (
    <div className="flex flex-col">
      <PageHeader title={t('audit.title')} description={t('audit.description')} />

      <div className="mb-3 grid grid-cols-2 gap-3 lg:grid-cols-[repeat(5,minmax(0,1fr))_auto] lg:items-end">
        <Field className="col-span-2 sm:col-span-1">
          <FieldLabel htmlFor="audit-action">{t('audit.action')}</FieldLabel>
          <Select value={f.action || ANY} onValueChange={(v) => set('action', v === ANY ? undefined : v)}>
            <SelectTrigger id="audit-action" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value={ANY}>{t('customers.any')}</SelectItem>
                {ACTIONS.map((a) => (
                  <SelectItem key={a} value={a}>
                    {text.action(a)}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </Field>
        <Field className="col-span-2 sm:col-span-1">
          <FieldLabel htmlFor="audit-entity">{t('audit.entity')}</FieldLabel>
          <Select value={f.entity || ANY} onValueChange={(v) => set('entity', v === ANY ? undefined : v)}>
            <SelectTrigger id="audit-entity" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value={ANY}>{t('customers.any')}</SelectItem>
                {ENTITIES.map((e) => (
                  <SelectItem key={e} value={e}>
                    {text.entity(e)}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </Field>
        {can('user.manage') && (
          <Field className="col-span-2 sm:col-span-1">
            <FieldLabel htmlFor="audit-actor">{t('audit.actor')}</FieldLabel>
            <Combobox
              id="audit-actor"
              options={(users.data ?? []).map((u) => ({ value: u.id, label: u.name || u.email, keywords: [u.email] }))}
              value={f.actorId || undefined}
              onChange={(v) => set('actorId', v)}
              placeholder={t('customers.any')}
            />
          </Field>
        )}
        <Field>
          <FieldLabel htmlFor="audit-from">{t('audit.from')}</FieldLabel>
          <DatePicker id="audit-from" value={f.from} onChange={(v) => set('from', v)} />
        </Field>
        <Field>
          <FieldLabel htmlFor="audit-to">{t('audit.to')}</FieldLabel>
          <DatePicker id="audit-to" value={f.to} onChange={(v) => set('to', v)} />
        </Field>
        {filtered && (
          <Button variant="ghost" onClick={() => setParams({})}>
            <XIcon data-icon="inline-start" />
            {t('customers.clearFilters')}
          </Button>
        )}
      </div>

      {list.isPending ? (
        <RowsSkeleton rows={8} />
      ) : list.error && !list.items.length ? (
        <LoadError error={list.error} onRetry={() => void list.refetch()} />
      ) : !list.items.length ? (
        <ListEmpty icon={FileClockIcon} title={filtered ? t('audit.noMatchesTitle') : t('audit.emptyTitle')} />
      ) : (
        <>
          <ul className="flex flex-col rounded-lg border bg-card">
            {list.items.map((e) => (
              <AuditRow key={e.id} entry={e} text={text} />
            ))}
          </ul>
          <PageNav {...list} />
        </>
      )}
    </div>
  )
}

/** One entry: a sentence, then on demand what changed and the technical details. */
function AuditRow({ entry: e, text }: { entry: AuditEntry; text: ReturnType<typeof useAuditText> }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const fields = visibleFields(e)
  const details = text.details(e.meta)
  const failed = /failed/.test(e.action)
  const update = !!(e.before && e.after)

  return (
    <li className="border-b last:border-b-0">
      <button
        type="button"
        className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5 text-left text-sm outline-none hover:bg-row-hover focus-visible:bg-row-hover focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        {open ? <ChevronDownIcon className="size-4 shrink-0" /> : <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" />}
        <time dateTime={e.createdAt} className="w-40 shrink-0 text-muted-foreground tabular-nums">
          {formatDateTime(e.createdAt)}
        </time>
        <span className="font-medium">{text.actor(e)}</span>
        <span className={cn('min-w-0 basis-full break-words sm:flex-1 sm:basis-auto', failed && 'text-destructive')}>
          {text.summary(e)}
          {update && fields.length > 0 && (
            <span className="text-muted-foreground"> · {fields.map(text.field).join(', ')}</span>
          )}
        </span>
      </button>
      {open && (
        <div className="flex flex-col gap-3 bg-muted/50 px-4 py-3 text-sm sm:pl-10">
          {fields.length > 0 && (
            <dl className="grid grid-cols-[minmax(7rem,auto)_1fr] gap-x-4 gap-y-1.5">
              {fields.map((k) => (
                <div key={k} className="contents">
                  <dt className="text-muted-foreground">{text.field(k)}</dt>
                  <dd className="min-w-0 break-words">
                    {update ? (
                      <>
                        <span className="text-muted-foreground line-through">{text.value(k, e.before?.[k])}</span>
                        {' → '}
                        {text.value(k, e.after?.[k])}
                      </>
                    ) : (
                      text.value(k, (e.after ?? e.before)?.[k])
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          )}
          {details.length > 0 && (
            <dl className="grid grid-cols-[minmax(7rem,auto)_1fr] gap-x-4 gap-y-1.5">
              {details.map(([label, v]) => (
                <div key={label} className="contents">
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="break-words">{v}</dd>
                </div>
              ))}
            </dl>
          )}
          {!fields.length && !details.length && <p className="text-muted-foreground">{t('audit.noDetails')}</p>}
          <details className="text-xs text-muted-foreground">
            <summary className="cursor-pointer select-none">{t('audit.technical')}</summary>
            <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-4 gap-y-0.5">
              {e.entityId && (
                <>
                  <dt>{t('audit.recordId')}</dt>
                  <dd className="font-mono break-all">{e.entityId}</dd>
                </>
              )}
              {e.ip && (
                <>
                  <dt>IP</dt>
                  <dd className="font-mono">{e.ip}</dd>
                </>
              )}
              {e.requestId && (
                <>
                  <dt>{t('audit.requestId')}</dt>
                  <dd className="font-mono break-all">{e.requestId}</dd>
                </>
              )}
            </dl>
          </details>
        </div>
      )}
    </li>
  )
}
