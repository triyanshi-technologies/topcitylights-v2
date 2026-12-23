import type { TFunction } from 'i18next'
import {
  AlarmClockIcon,
  ChartColumnIcon,
  ContactRoundIcon,
  DownloadIcon,
  LockIcon,
  PackageIcon,
  PhoneCallIcon,
  PrinterIcon,
  UserPlusIcon,
  UserRoundCheckIcon,
  UsersRoundIcon,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import { BarTable, StatTile } from '@/components/charts'
import { Combobox } from '@/components/combobox'
import { DatePicker } from '@/components/date-picker'
import { ListEmpty, LoadError, RowsSkeleton } from '@/components/list-states'
import { PageHeader } from '@/components/page-header'
import { BreakdownCard, QuietCard, TrendCard, type Dimension } from '@/components/report-parts'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Field, FieldLabel } from '@/components/ui/field'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useCan } from '@/lib/auth'
import { NOTE_KINDS, saveFile, useActiveUsers } from '@/lib/customers'
import { countryName, dayOf, formatBucket, formatRange, qs } from '@/lib/format'
import { daysIn, PRESETS, presetRange, quietLink, toCsv, useReport, yearBefore, type Bucket, type Cell, type Range, type Report } from '@/lib/reports'
import { cn } from '@/lib/utils'

const TABS = ['overview', 'customers', 'team', 'products'] as const
const ICONS = { overview: ChartColumnIcon, customers: ContactRoundIcon, team: UsersRoundIcon, products: PackageIcon }
const DIMENSIONS: Dimension[] = ['type', 'grade', 'source', 'businessType', 'country']
const DAY = /^\d{4}-\d{2}-\d{2}$/

const COMPARE = ['previous', 'lastYear', 'custom'] as const

/** `/reports/:tab`. Periods and person live in the URL, so a report can be bookmarked and sent to a colleague. */
export default function ReportsPage() {
  const { t } = useTranslation()
  const can = useCan()
  const navigate = useNavigate()
  const { tab } = useParams()
  const [params, setParams] = useSearchParams()
  const current = TABS.find((x) => x === tab) ?? 'overview'

  const datesOf = (from: string | null, to: string | null) => (from && to && DAY.test(from) && DAY.test(to) ? { from, to } : undefined)
  const custom = datesOf(params.get('from'), params.get('to'))
  const preset = PRESETS.find((p) => p === params.get('period')) ?? 'last30'
  const range = custom ?? presetRange(preset)
  const compareCustom = datesOf(params.get('compareFrom'), params.get('compareTo'))
  const compareWith = compareCustom ? 'custom' : (COMPARE.find((c) => c === params.get('compare') && c !== 'custom') ?? 'previous')
  // The previous period is left to the server.
  const compare = compareCustom ?? (compareWith === 'lastYear' ? yearBefore(range) : undefined)
  const ownerId = params.get('ownerId') ?? undefined
  const pickOwner = can('user.manage')

  const allowed = can('customer.read')
  const report = useReport(range, { compare, ownerId, enabled: allowed })
  const users = useActiveUsers(pickOwner)

  if (!allowed) return <ListEmpty icon={LockIcon} title={t('customers.noAccessTitle')} description={t('customers.noAccessDescription')} />

  const update = (next: Record<string, string | undefined>) =>
    setParams(qs({ ...Object.fromEntries(params), ...next }), { replace: true })
  // Clearing a date goes back to the preset, or to the previous period.
  const setRange = (r?: Range) => update({ period: undefined, from: r?.from, to: r?.to })
  const setCompare = (r?: Range) => update({ compare: undefined, compareFrom: r?.from, compareTo: r?.to })

  const r = report.data
  const p = r?.period
  const [days, previousDays] = p ? [daysIn(p), daysIn({ from: p.previousFrom, to: p.previousTo })] : [0, 0]
  return (
    <div className="flex w-full flex-col">
      <PageHeader
        title={t('reports.title')}
        description={
          p
            ? t('reports.compared', { period: formatRange(p.from, p.to), previous: formatRange(p.previousFrom, p.previousTo) }) +
              // Totals of a longer period are naturally higher.
              (days === previousDays ? '' : ` (${t('reports.lengths', { days, previousDays })})`)
            : t('reports.description')
        }
        actions={
          <div className="flex flex-wrap gap-2 print:hidden">
            <Button variant="outline" disabled={!r} onClick={() => window.print()}>
              <PrinterIcon data-icon="inline-start" />
              {t('reports.print')}
            </Button>
            {/* It holds customer names, so it needs the same permission as the customer export. */}
            {can('customer.export') && <DownloadButton report={r} />}
          </div>
        }
      />

      <div className="mb-3 flex flex-wrap items-end gap-3 print:hidden">
        <Field className="w-full sm:w-44">
          <FieldLabel htmlFor="report-period">{t('reports.period')}</FieldLabel>
          <Select
            value={custom ? 'custom' : preset}
            onValueChange={(v) => update(v === 'custom' ? { period: undefined, ...range } : { period: v, from: undefined, to: undefined })}
          >
            <SelectTrigger id="report-period" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {[...PRESETS, 'custom' as const].map((p) => (
                  <SelectItem key={p} value={p}>
                    {t(`reports.presets.${p}`)}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </Field>
        {custom && <RangeFields id="report" value={custom} onChange={setRange} />}
        <Field className="w-full sm:w-52">
          <FieldLabel htmlFor="report-compare">{t('reports.compareWith')}</FieldLabel>
          <Select
            value={compareWith}
            onValueChange={(v) =>
              v === 'custom'
                ? setCompare(p ? { from: p.previousFrom, to: p.previousTo } : yearBefore(range))
                : update({ compare: v === 'previous' ? undefined : v, compareFrom: undefined, compareTo: undefined })
            }
          >
            <SelectTrigger id="report-compare" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {COMPARE.map((c) => (
                  <SelectItem key={c} value={c}>
                    {t(`reports.compare.${c}`)}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </Field>
        {compareCustom && <RangeFields id="report-compare" value={compareCustom} onChange={setCompare} />}
        {pickOwner && (
          <Field className="w-full sm:w-52">
            <FieldLabel htmlFor="report-owner">{t('customers.fields.owner')}</FieldLabel>
            <Combobox
              id="report-owner"
              options={(users.data ?? []).map((u) => ({ value: u.id, label: u.name || u.email, keywords: [u.email] }))}
              value={ownerId}
              onChange={(v) => update({ ownerId: v })}
              placeholder={t('reports.everyone')}
            />
          </Field>
        )}
      </div>

      <Tabs value={current} onValueChange={(v) => void navigate({ pathname: v === 'overview' ? '/reports' : `/reports/${v}`, search: params.toString() })}>
        <TabsList variant="menu" aria-label={t('reports.title')}>
          {TABS.map((x) => {
            const Icon = ICONS[x]
            return (
              <TabsTrigger key={x} value={x}>
                <Icon />
                {t(`reports.tabs.${x}`)}
              </TabsTrigger>
            )
          })}
        </TabsList>
        {report.error ? (
          <LoadError error={report.error} onRetry={() => void report.refetch()} />
        ) : !r ? (
          <RowsSkeleton rows={10} />
        ) : (
          // Every tab is in the page, so that printing gives the whole report.
          TABS.map((x) => (
            <TabsContent
              key={x}
              value={x}
              forceMount
              className={cn('flex flex-col gap-4 pt-4 transition-opacity data-[state=inactive]:hidden print:flex!', report.isPlaceholderData && 'opacity-60')}
            >
              {x === 'overview' && <Overview report={r} ownerId={ownerId} />}
              {x === 'customers' && (
                <div className="grid items-start gap-4 lg:grid-cols-2">
                  {DIMENSIONS.map((by) => (
                    <BreakdownCard key={by} report={r} by={by} ownerId={ownerId} compare />
                  ))}
                  <QuietCard report={r} ownerId={ownerId} />
                </div>
              )}
              {x === 'team' && <TeamTable report={r} />}
              {x === 'products' && <ProductsCard report={r} />}
            </TabsContent>
          ))
        )}
      </Tabs>
    </div>
  )
}

/** A start and an end day. Picking a start after the end (or the reverse) moves the other one along. */
function RangeFields({ id, value, onChange }: { id: string; value: Range; onChange: (r?: Range) => void }) {
  const { t } = useTranslation()
  const today = dayOf(new Date())
  return (
    <>
      <Field className="w-full sm:w-40">
        <FieldLabel htmlFor={`${id}-from`}>{t('reports.from')}</FieldLabel>
        <DatePicker id={`${id}-from`} value={value.from} max={today} onChange={(v) => onChange(v ? { from: v, to: v > value.to ? v : value.to } : undefined)} />
      </Field>
      <Field className="w-full sm:w-40">
        <FieldLabel htmlFor={`${id}-to`}>{t('reports.to')}</FieldLabel>
        <DatePicker id={`${id}-to`} value={value.to} max={today} onChange={(v) => onChange(v ? { from: v < value.from ? v : value.from, to: v } : undefined)} />
      </Field>
    </>
  )
}

function Overview({ report: r, ownerId }: { report: Report; ownerId?: string }) {
  const { t } = useTranslation()
  const { totals } = r
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        <StatTile label={t('reports.customers')} value={totals.customers} note={t('reports.customersNote')} icon={ContactRoundIcon} tone="blue" to={`/customers${qs({ ownerId })}`} />
        <StatTile label={t('reports.added')} value={totals.added.current} change={totals.added} icon={UserPlusIcon} tone="green" />
        <StatTile label={t('reports.followUps')} value={totals.followUps.current} change={totals.followUps} icon={PhoneCallIcon} tone="teal" />
        <StatTile label={t('reports.contacted')} value={totals.contacted.current} change={totals.contacted} icon={UserRoundCheckIcon} tone="violet" />
        <StatTile label={t('reports.quiet')} value={totals.quiet} note={t('reports.quietNote', { days: r.period.quietDays })} icon={AlarmClockIcon} tone="amber" to={quietLink(ownerId)} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <TrendCard report={r} measure="added" compare />
        <TrendCard report={r} measure="followUps" compare />
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <BreakdownCard report={r} by="type" ownerId={ownerId} compare className="print:hidden" />
        <Card>
          <CardHeader>
            <CardTitle>{t('reports.byKind')}</CardTitle>
          </CardHeader>
          <CardContent>
            <BarTable
              columns={[t('customers.fields.type'), t('reports.followUps'), t('reports.previous')]}
              rows={r.kinds.map((k) => ({ key: k.kind, label: t(`customers.timeline.kinds.${k.kind}`), value: k.current, extras: [k.previous] }))}
            />
          </CardContent>
        </Card>
      </div>
    </>
  )
}

function TeamTable({ report: r }: { report: Report }) {
  const { t } = useTranslation()
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('reports.teamTitle')}</CardTitle>
        <CardDescription>{t('reports.teamDescription')}</CardDescription>
      </CardHeader>
      <CardContent>
        {!r.team.length ? (
          <ListEmpty icon={UsersRoundIcon} title={t('reports.nothing')} />
        ) : (
          <div className="overflow-hidden rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('reports.member')}</TableHead>
                  {teamHeads(t).map((h, i) => (
                    <TableHead key={i} className="text-right">
                      {h}
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {r.team.map((m) => (
                  <TableRow key={m.id ?? ''}>
                    <TableCell className="font-medium">{m.name ?? t('reports.unknown')}</TableCell>
                    {teamCells(m).map((n, i) => (
                      <TableCell key={i} className={cn('text-right tabular-nums', n === 0 && 'text-muted-foreground')}>
                        {n.toLocaleString()}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

/** The team table's number columns, on screen and in the download. */
const teamHeads = (t: TFunction) => [
  t('reports.followUps'),
  t('reports.previous'),
  ...NOTE_KINDS.map((k) => t(`customers.timeline.kinds.${k}`)),
  t('nav.customers'),
  t('reports.new'),
  t('reports.previous'),
  t('reports.quiet'),
]
const teamCells = (m: Report['team'][number]) => [
  m.followUps,
  m.followUpsBefore,
  ...NOTE_KINDS.map((k) => m.kinds[k] ?? 0),
  m.customers,
  m.added,
  m.addedBefore,
  m.quiet,
]

function ProductsCard({ report: r }: { report: Report }) {
  const { t } = useTranslation()
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('reports.productsTitle')}</CardTitle>
        <CardDescription>{t('reports.productsDescription')}</CardDescription>
      </CardHeader>
      <CardContent>
        <BarTable
          columns={[t('reports.product'), t('nav.customers'), t('reports.new'), t('reports.previous')]}
          rows={r.products.map((p) => ({ key: p.id, label: p.name, to: `/products/${p.id}`, value: p.customers, extras: [p.added, p.addedBefore] }))}
        />
      </CardContent>
    </Card>
  )
}

/** The whole report as one CSV: a titled table after another, as on the tabs. */
function DownloadButton({ report: r }: { report?: Report }) {
  const { t } = useTranslation()
  const download = () => {
    if (!r) return
    const change = (label: string, c: { current: number; previous: number }): Cell[] => [label, c.current, c.previous]
    const bucket = (b: Bucket): Cell[] => [formatBucket(b.start, r.period.unit), b.added, b.followUps]
    const rows: Cell[][] = [
      [t('reports.title'), formatRange(r.period.from, r.period.to), formatRange(r.period.previousFrom, r.period.previousTo)],
      [t('reports.customers'), r.totals.customers],
      change(t('reports.added'), r.totals.added),
      change(t('reports.followUps'), r.totals.followUps),
      ...r.kinds.map((k) => change(t(`customers.timeline.kinds.${k.kind}`), k)),
      change(t('reports.contacted'), r.totals.contacted),
      [`${t('reports.quiet')} (${t('reports.quietNote', { days: r.period.quietDays })})`, r.totals.quiet],
      [],
      [t('reports.period'), t('reports.added'), t('reports.followUps')],
      ...r.trend.map(bucket),
      [],
      [t('reports.compareWith'), t('reports.added'), t('reports.followUps')],
      ...r.previousTrend.map(bucket),
      ...DIMENSIONS.flatMap((by) => [
        [],
        [t(`customers.fields.${by}`), t('nav.customers'), t('reports.new'), t('reports.previous')],
        ...r.breakdown[by].map((s) => [!s.id ? t('reports.notSet') : by === 'country' ? countryName(s.id) : (s.name ?? t('reports.unknown')), s.total, s.added, s.addedBefore]),
      ]),
      [],
      [t('reports.member'), ...teamHeads(t)],
      ...r.team.map((m) => [m.name ?? t('reports.unknown'), ...teamCells(m)]),
      [],
      [t('reports.product'), t('products.fields.sku'), t('nav.customers'), t('reports.new'), t('reports.previous')],
      ...r.products.map((p) => [p.name, p.sku, p.customers, p.added, p.addedBefore]),
      [],
      [t('reports.quietTitle'), t('customers.fields.code'), t('customers.fields.owner'), t('customers.fields.lastActivity')],
      ...r.quiet.map((c) => [c.name, c.code, c.owner.name, dayOf(new Date(c.lastActivityAt))]),
    ]
    saveFile(new Blob([toCsv(rows)], { type: 'text/csv;charset=utf-8' }), `report-${r.period.from}-${r.period.to}.csv`)
  }
  return (
    <Button disabled={!r} onClick={download}>
      <DownloadIcon data-icon="inline-start" />
      {t('reports.downloadCsv')}
    </Button>
  )
}
