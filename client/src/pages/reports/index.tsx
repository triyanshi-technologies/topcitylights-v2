import type { TFunction } from 'i18next'
import {
  AlarmClockIcon,
  CalendarRangeIcon,
  ChartColumnIcon,
  ContactRoundIcon,
  DownloadIcon,
  LockIcon,
  PackageIcon,
  PhoneCallIcon,
  PrinterIcon,
  RotateCcwIcon,
  UserPlusIcon,
  UserRoundCheckIcon,
  UsersRoundIcon,
} from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import {
  DeltaBadge,
  KindsChart,
  LegendItem,
  ProductsBarChart,
  RankedBarList,
  StatTile,
  TeamActivityChart,
} from '@/components/charts'
import { Combobox } from '@/components/combobox'
import { DatePicker } from '@/components/date-picker'
import { ListEmpty, LoadError } from '@/components/list-states'
import { PageHeader } from '@/components/page-header'
import { PageNav } from '@/components/page-nav'
import { BreakdownCard, DonutBreakdownCard, QuietCard, TrendCard, type Dimension } from '@/components/report-parts'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useCan } from '@/lib/auth'
import { NOTE_KINDS, saveFile, useActiveUsers } from '@/lib/customers'
import { countryName, dayOf, formatBucket, formatRange, formatShortRange, qs } from '@/lib/format'
import { PAGE_SIZES } from '@/lib/paged'
import {
  daysIn,
  PRESETS,
  presetRange,
  quietLink,
  toCsv,
  useReport,
  yearBefore,
  type Bucket,
  type Cell,
  type Range,
  type Report,
} from '@/lib/reports'
import { CHART_COMPARE_COLOR } from '@/lib/tone'
import { cn } from '@/lib/utils'

const TABS = ['overview', 'customers', 'team', 'products'] as const
const ICONS = { overview: ChartColumnIcon, customers: ContactRoundIcon, team: UsersRoundIcon, products: PackageIcon }
const DIMENSIONS: Dimension[] = ['type', 'grade', 'source', 'businessType', 'country']
const BAR_DIMENSIONS: Dimension[] = ['source', 'businessType', 'country']
const DAY = /^\d{4}-\d{2}-\d{2}$/

const COMPARE = ['previous', 'lastYear', 'custom'] as const

/** `/reports/:tab`. Periods and owner live in the URL so every report view can be bookmarked and shared. */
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
  const compare = compareCustom ?? (compareWith === 'lastYear' ? yearBefore(range) : undefined)
  const ownerId = params.get('ownerId') ?? undefined
  const pickOwner = can('user.manage')
  const hasFilters = preset !== 'last30' || !!custom || compareWith !== 'previous' || !!ownerId

  const allowed = can('customer.read')
  const report = useReport(range, { compare, ownerId, enabled: allowed })
  const users = useActiveUsers(pickOwner)

  if (!allowed) {
    return <ListEmpty icon={LockIcon} title={t('customers.noAccessTitle')} description={t('customers.noAccessDescription')} />
  }

  const update = (next: Record<string, string | undefined>) =>
    setParams(qs({ ...Object.fromEntries(params), ...next }), { replace: true })
  const setRange = (r?: Range) => update({ period: undefined, from: r?.from, to: r?.to })
  const setCompare = (r?: Range) => update({ compare: undefined, compareFrom: r?.from, compareTo: r?.to })
  const resetFilters = () => setParams({}, { replace: true })

  const r = report.data
  const p = r?.period
  const [days, previousDays] = p ? [daysIn(p), daysIn({ from: p.previousFrom, to: p.previousTo })] : [0, 0]

  return (
    <div className="flex w-full flex-col gap-4">
      <PageHeader
        className="mb-0"
        title={t('reports.title')}
        description={t('reports.description')}
        actions={
          <div className="flex flex-wrap gap-2 print:hidden">
            <Button variant="outline" disabled={!r} onClick={() => window.print()}>
              <PrinterIcon data-icon="inline-start" />
              {t('reports.print')}
            </Button>
            {can('customer.export') && <DownloadButton report={r} />}
          </div>
        }
      />

      <div className="flex flex-col gap-2.5 rounded-xl border bg-card p-3">
        <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-center print:hidden">
          <div className="w-full sm:w-44">
            <Select
              value={custom ? 'custom' : preset}
              onValueChange={(v) => update(v === 'custom' ? { period: undefined, ...range } : { period: v, from: undefined, to: undefined })}
            >
              <SelectTrigger id="report-period" aria-label={t('reports.period')} className="w-full bg-background">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {[...PRESETS, 'custom' as const].map((item) => (
                    <SelectItem key={item} value={item}>
                      {t(`reports.presets.${item}`)}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>

          {custom && <RangeFields id="report" value={custom} onChange={setRange} />}

          <span className="hidden px-0.5 text-xs text-muted-foreground sm:inline">{t('reports.compareWith')}</span>

          <div className="w-full sm:w-48">
            <Select
              value={compareWith}
              onValueChange={(v) =>
                v === 'custom'
                  ? setCompare(p ? { from: p.previousFrom, to: p.previousTo } : yearBefore(range))
                  : update({ compare: v === 'previous' ? undefined : v, compareFrom: undefined, compareTo: undefined })
              }
            >
              <SelectTrigger id="report-compare" aria-label={t('reports.compareWith')} className="w-full bg-background">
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
          </div>

          {compareCustom && <RangeFields id="report-compare" value={compareCustom} onChange={setCompare} />}

          {pickOwner && (
            <div className="w-full sm:w-48">
              <Combobox
                id="report-owner"
                aria-label={t('customers.fields.owner')}
                options={(users.data ?? []).map((u) => ({ value: u.id, label: u.name || u.email, keywords: [u.email] }))}
                value={ownerId}
                onChange={(v) => update({ ownerId: v })}
                placeholder={t('reports.everyone')}
              />
            </div>
          )}

          {hasFilters && (
            <Button variant="ghost" size="sm" onClick={resetFilters} className="justify-self-start text-muted-foreground hover:text-foreground sm:ml-auto">
              <RotateCcwIcon data-icon="inline-start" />
              {t('reports.reset')}
            </Button>
          )}
        </div>

        {p && (
          <div className="flex flex-wrap items-center gap-2 border-t border-border/70 pt-2.5 text-xs">
            <span className="inline-flex items-center gap-1.5 rounded-md border bg-field px-2 py-1 font-medium text-foreground tabular-nums">
              <CalendarRangeIcon className="size-3.5 shrink-0 text-primary" />
              <span>{formatShortRange(p.from, p.to)}</span>
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-md bg-muted px-2 py-1 text-muted-foreground tabular-nums">
              <span>{t('reports.comparedShort')}:</span>
              <span className="font-medium text-foreground/80">{formatShortRange(p.previousFrom, p.previousTo)}</span>
            </span>
            {days !== previousDays && (
              <span className="inline-flex items-center rounded-md bg-tone-amber px-2 py-1 font-medium text-tone-amber-fg tabular-nums">
                {t('reports.lengths', { days, previousDays })}
              </span>
            )}
          </div>
        )}
      </div>

      <Tabs
        value={current}
        onValueChange={(v) => void navigate({ pathname: v === 'overview' ? '/reports' : `/reports/${v}`, search: params.toString() })}
      >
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
          <div className="pt-4">
            <LoadError error={report.error} onRetry={() => void report.refetch()} />
          </div>
        ) : !r ? (
          <ReportSkeleton />
        ) : (
          TABS.map((x) => (
            <TabsContent
              key={x}
              value={x}
              forceMount
              className={cn(
                'flex flex-col gap-4 pt-3 transition-opacity data-[state=inactive]:hidden print:flex!',
                report.isPlaceholderData && 'opacity-60',
              )}
            >
              {x === 'overview' && <Overview report={r} ownerId={ownerId} />}
              {x === 'customers' && <CustomersTab report={r} ownerId={ownerId} />}
              {x === 'team' && <TeamTab report={r} />}
              {x === 'products' && <ProductsTab report={r} ownerId={ownerId} />}
            </TabsContent>
          ))
        )}
      </Tabs>
    </div>
  )
}

function ReportSkeleton() {
  return (
    <div className="flex flex-col gap-4 pt-3" aria-hidden>
      <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {Array.from({ length: 5 }, (_, i) => (
          <Skeleton key={i} className="h-[112px] rounded-xl" />
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Skeleton className="h-[320px] rounded-xl" />
        <Skeleton className="h-[320px] rounded-xl" />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Skeleton className="h-[290px] rounded-xl" />
        <Skeleton className="h-[290px] rounded-xl" />
      </div>
    </div>
  )
}

/** Start and end day pickers keeping the range valid. */
function RangeFields({ id, value, onChange }: { id: string; value: Range; onChange: (r?: Range) => void }) {
  const { t } = useTranslation()
  const today = dayOf(new Date())
  return (
    <div className="grid w-full grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-1.5 sm:flex sm:w-auto">
      <div className="min-w-0 sm:w-36">
        <DatePicker
          id={`${id}-from`}
          aria-label={t('reports.from')}
          value={value.from}
          max={today}
          onChange={(v) => onChange(v ? { from: v, to: v > value.to ? v : value.to } : undefined)}
        />
      </div>
      <span className="text-xs text-muted-foreground">-</span>
      <div className="min-w-0 sm:w-36">
        <DatePicker
          id={`${id}-to`}
          aria-label={t('reports.to')}
          value={value.to}
          max={today}
          onChange={(v) => onChange(v ? { from: v < value.from ? v : value.from, to: v } : undefined)}
        />
      </div>
    </div>
  )
}

function Overview({ report: r, ownerId }: { report: Report; ownerId?: string }) {
  const { t } = useTranslation()
  const { totals, period } = r
  const currentLabel = formatShortRange(period.from, period.to, false)
  const previousLabel = formatShortRange(period.previousFrom, period.previousTo, false)
  const kindData = r.kinds.map((k) => ({
    kind: k.kind,
    label: t(`customers.timeline.kinds.${k.kind}`),
    current: k.current,
    previous: k.previous,
  }))

  return (
    <>
      <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        <StatTile label={t('reports.customers')} value={totals.customers} note={t('reports.customersNote')} icon={ContactRoundIcon} tone="blue" to={`/customers${qs({ ownerId })}`} />
        <StatTile label={t('reports.added')} value={totals.added.current} change={totals.added} icon={UserPlusIcon} tone="green" />
        <StatTile label={t('reports.followUps')} value={totals.followUps.current} change={totals.followUps} icon={PhoneCallIcon} tone="teal" />
        <StatTile label={t('reports.contacted')} value={totals.contacted.current} change={totals.contacted} icon={UserRoundCheckIcon} tone="violet" />
        <StatTile label={t('reports.quiet')} value={totals.quiet} note={t('reports.quietNote', { days: period.quietDays })} icon={AlarmClockIcon} tone="amber" to={quietLink(ownerId)} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <TrendCard report={r} measure="added" compare />
        <TrendCard report={r} measure="followUps" compare />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <DonutBreakdownCard report={r} by="type" ownerId={ownerId} className="print:hidden" />
        <Card className="min-w-0">
          <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
            <CardTitle>{t('reports.byKind')}</CardTitle>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <LegendItem color="var(--chart-2)" label={currentLabel} />
              <LegendItem color={CHART_COMPARE_COLOR} label={previousLabel} />
            </div>
          </CardHeader>
          <CardContent>
            <KindsChart
              data={kindData}
              currentLabel={currentLabel}
              previousLabel={previousLabel}
              height={230}
            />
          </CardContent>
        </Card>
      </div>
    </>
  )
}

function CustomersTab({ report: r, ownerId }: { report: Report; ownerId?: string }) {
  return (
    <>
      <div className="grid gap-4 lg:grid-cols-2">
        <DonutBreakdownCard report={r} by="type" ownerId={ownerId} />
        <DonutBreakdownCard report={r} by="grade" ownerId={ownerId} />
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-2 xl:grid-cols-3">
        {BAR_DIMENSIONS.map((by) => (
          <BreakdownCard key={by} report={r} by={by} ownerId={ownerId} compare />
        ))}
      </div>
      <QuietCard report={r} ownerId={ownerId} columns={2} />
    </>
  )
}

function TeamTab({ report: r }: { report: Report }) {
  const { t } = useTranslation()
  const chartRows = r.team.map((m) => ({
    name: m.name ?? t('reports.unknown'),
    NOTE: m.kinds.NOTE ?? 0,
    CALL: m.kinds.CALL ?? 0,
    MEETING: m.kinds.MEETING ?? 0,
    VISIT: m.kinds.VISIT ?? 0,
    total: m.followUps,
  }))
  const hasActivity = chartRows.some((m) => m.total > 0)

  return (
    <>
      {hasActivity && (
        <Card className="min-w-0">
          <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
            <CardTitle>{t('reports.teamChartTitle')}</CardTitle>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <LegendItem color="var(--chart-1)" label={t('customers.timeline.kinds.NOTE')} />
              <LegendItem color="var(--chart-2)" label={t('customers.timeline.kinds.CALL')} />
              <LegendItem color="var(--chart-5)" label={t('customers.timeline.kinds.MEETING')} />
              <LegendItem color="var(--chart-4)" label={t('customers.timeline.kinds.VISIT')} />
            </div>
          </CardHeader>
          <CardContent>
            <TeamActivityChart
              rows={chartRows}
              kindLabels={{
                NOTE: t('customers.timeline.kinds.NOTE'),
                CALL: t('customers.timeline.kinds.CALL'),
                MEETING: t('customers.timeline.kinds.MEETING'),
                VISIT: t('customers.timeline.kinds.VISIT'),
              }}
            />
          </CardContent>
        </Card>
      )}

      <Card className="min-w-0">
        <CardHeader>
          <CardTitle>{t('reports.teamTitle')}</CardTitle>
          <CardDescription>{t('reports.teamDescription')}</CardDescription>
        </CardHeader>
        <CardContent>
          {!r.team.length ? (
            <ListEmpty icon={UsersRoundIcon} title={t('reports.nothing')} />
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table className="min-w-[680px]">
                <TableHeader>
                  <TableRow className="bg-field/70 hover:bg-field/70">
                    <TableHead rowSpan={2} className="min-w-36 align-bottom">
                      {t('reports.member')}
                    </TableHead>
                    <TableHead colSpan={2} className="border-l text-center">
                      {t('reports.followUps')}
                    </TableHead>
                    <TableHead colSpan={NOTE_KINDS.length} className="border-l text-center">
                      {t('reports.breakdown')}
                    </TableHead>
                    <TableHead colSpan={3} className="border-l text-center">
                      {t('reports.customersByOwner')}
                    </TableHead>
                  </TableRow>
                  <TableRow className="bg-field/40 hover:bg-field/40">
                    <TableHead className="border-l text-right">{t('reports.total')}</TableHead>
                    <TableHead className="text-right">{t('reports.change')}</TableHead>
                    {NOTE_KINDS.map((k, i) => (
                      <TableHead key={k} className={cn('text-right', i === 0 && 'border-l')}>
                        {t(`customers.timeline.kinds.${k}`)}
                      </TableHead>
                    ))}
                    <TableHead className="border-l text-right">{t('reports.total')}</TableHead>
                    <TableHead className="text-right">{t('reports.new')}</TableHead>
                    <TableHead className="text-right">{t('reports.quiet')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {r.team.map((m) => (
                    <TableRow key={m.id ?? ''}>
                      <TableCell className="font-medium">
                        {m.id ? (
                          <Link to={`/customers?ownerId=${m.id}`} className="hover:text-primary hover:underline">
                            {m.name ?? t('reports.unknown')}
                          </Link>
                        ) : (
                          (m.name ?? t('reports.unknown'))
                        )}
                      </TableCell>
                      <TableCell className={cn('border-l text-right font-semibold tabular-nums', m.followUps === 0 && 'text-muted-foreground')}>
                        {m.followUps.toLocaleString()}
                      </TableCell>
                      <TableCell className="text-right">
                        <DeltaBadge current={m.followUps} previous={m.followUpsBefore} showPercent={false} />
                      </TableCell>
                      {NOTE_KINDS.map((k, i) => {
                        const v = m.kinds[k] ?? 0
                        return (
                          <TableCell key={k} className={cn('text-right tabular-nums', i === 0 && 'border-l', v === 0 && 'text-muted-foreground')}>
                            {v.toLocaleString()}
                          </TableCell>
                        )
                      })}
                      <TableCell className={cn('border-l text-right font-medium tabular-nums', m.customers === 0 && 'text-muted-foreground')}>
                        {m.customers.toLocaleString()}
                      </TableCell>
                      <TableCell className={cn('text-right tabular-nums', m.added > 0 ? 'font-medium text-tone-green-fg' : 'text-muted-foreground')}>
                        {m.added > 0 ? `+${m.added.toLocaleString()}` : '0'}
                      </TableCell>
                      <TableCell className={cn('text-right tabular-nums', m.quiet > 0 ? 'font-medium text-tone-amber-fg' : 'text-muted-foreground')}>
                        {m.quiet.toLocaleString()}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </>
  )
}

/** The team columns for the CSV export. */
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

function ProductsTab({ report: r, ownerId }: { report: Report; ownerId?: string }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const resetKey = `${r.period.from}-${r.period.to}-${ownerId ?? ''}-${r.products.length}`
  const [limit, setLimit] = useState(PAGE_SIZES[0])
  const [state, setState] = useState({ key: resetKey, page: 1 })

  const total = r.products.length
  const pages = Math.max(1, Math.ceil(total / limit))
  const page = state.key === resetKey ? Math.min(state.page, pages) : 1
  const setPage = (next: number) => setState({ key: resetKey, page: next })
  const handleLimit = (size: number) => {
    const nextPage = Math.floor(((page - 1) * limit) / size) + 1
    setLimit(size)
    setState({ key: resetKey, page: nextPage })
  }

  const maxValue = Math.max(1, ...r.products.map((p) => p.customers))
  const totalValue = Math.max(1, r.products.reduce((n, p) => n + p.customers, 0))
  const visible = r.products.slice((page - 1) * limit, page * limit)

  return (
    <>
      {r.products.length > 0 && (
        <Card className="min-w-0">
          <CardHeader>
            <CardTitle>{t('reports.productsChartTitle')}</CardTitle>
            <CardDescription>{t('reports.productsDescription')}</CardDescription>
          </CardHeader>
          <CardContent>
            <ProductsBarChart rows={r.products} onSelect={(id) => void navigate(`/products/${id}`)} />
          </CardContent>
        </Card>
      )}

      <Card className="min-w-0">
        <CardHeader>
          <CardTitle>{t('reports.productsTitle')}</CardTitle>
        </CardHeader>
        <CardContent>
          <RankedBarList
            color="var(--chart-1)"
            showCompare
            maxValue={maxValue}
            totalValue={totalValue}
            rows={visible.map((p) => ({
              key: p.id,
              label: p.name,
              hint: p.sku,
              to: `/products/${p.id}`,
              value: p.customers,
              added: p.added,
              addedBefore: p.addedBefore,
            }))}
          />
          <PageNav
            page={page}
            pages={pages}
            limit={limit}
            total={total}
            setPage={setPage}
            setLimit={handleLimit}
            className="print:hidden"
          />
        </CardContent>
      </Card>
    </>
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
