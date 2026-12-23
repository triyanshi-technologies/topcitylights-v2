import type { TFunction } from 'i18next'
import { AlarmClockIcon, ArrowRightIcon, CheckCircle2Icon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import {
  ActivityTrendChart,
  DonutBreakdown,
  LegendItem,
  RankedBarList,
  TrendChart,
  type DonutSlice,
  type RankedBar,
} from '@/components/charts'
import { ListEmpty } from '@/components/list-states'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { countryName, formatBucket, formatRelative, formatShortRange, qs } from '@/lib/format'
import { quietLink, type Bucket, type Report, type Slice } from '@/lib/reports'
import { CHART_COMPARE_COLOR } from '@/lib/tone'
import { cn } from '@/lib/utils'

/** Shared cards used by the Dashboard and Reports pages. */

const PER = { day: 'reports.perDay', week: 'reports.perWeek', month: 'reports.perMonth' } as const

/** Which filter of the customer list shows a slice's customers. */
const FILTER = { type: 'typeId', source: 'sourceId', grade: 'gradeId', businessType: 'businessTypeId', country: 'countryCode' } as const
export type Dimension = keyof typeof FILTER

const DIMENSION_COLORS: Record<Dimension, string> = {
  type: 'var(--chart-1)',
  grade: 'var(--chart-5)',
  source: 'var(--chart-2)',
  businessType: 'var(--chart-3)',
  country: 'var(--chart-4)',
}

const MAX_BARS = 10

function sliceLabel(s: Slice, by: Dimension, t: TFunction) {
  if (!s.id) return t('reports.notSet')
  return by === 'country' ? countryName(s.id) : (s.name ?? t('reports.unknown'))
}

function summarizeSlices(slices: Slice[], maxBars: number) {
  const cut = slices.length > maxBars ? maxBars - 1 : slices.length
  const head = slices.slice(0, cut)
  const tail = slices.slice(cut)
  const other = tail.length
    ? {
        id: 'other' as string | null,
        name: null,
        total: tail.reduce((n, s) => n + s.total, 0),
        added: tail.reduce((n, s) => n + s.added, 0),
        addedBefore: tail.reduce((n, s) => n + s.addedBefore, 0),
      }
    : null
  return { head, other }
}

/** Single-measure period trend card with clean inline legend in the header. */
export function TrendCard({
  report,
  measure,
  compare,
  color,
  height = 240,
}: {
  report: Report
  measure: 'added' | 'followUps'
  compare?: boolean
  color?: string
  height?: number
}) {
  const { t } = useTranslation()
  const { unit, from, to, previousFrom, previousTo } = report.period
  const seriesColor = color ?? (measure === 'added' ? 'var(--chart-3)' : 'var(--chart-2)')
  const points = (buckets: Bucket[]) =>
    buckets.map((p) => ({ label: formatBucket(p.start, unit, true), title: formatBucket(p.start, unit), value: p[measure] }))
  const name = t(`reports.${measure}`)
  const total = report.totals[measure].current

  const currentLabel = formatShortRange(from, to, false)
  const previousLabel = formatShortRange(previousFrom, previousTo, false)

  return (
    <Card className="min-w-0">
      <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-col gap-0.5">
          <div className="flex flex-wrap items-baseline gap-2">
            <CardTitle>{name}</CardTitle>
            <span className="text-sm font-semibold text-muted-foreground tabular-nums">{total.toLocaleString()}</span>
          </div>
          <CardDescription>{t(PER[unit])}</CardDescription>
        </div>
        {compare && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 sm:justify-end">
            <LegendItem color={seriesColor} label={currentLabel} />
            <LegendItem color={CHART_COMPARE_COLOR} label={previousLabel} dashed={report.trend.length > 7} />
          </div>
        )}
      </CardHeader>
      <CardContent>
        <TrendChart
          name={name}
          color={seriesColor}
          height={height}
          points={points(report.trend)}
          compare={compare ? { name: currentLabel, previous: previousLabel, points: points(report.previousTrend) } : undefined}
        />
      </CardContent>
    </Card>
  )
}

/** Unified dashboard activity card toggling between Follow-ups and New customers. */
export function ActivityCard({ report, className }: { report: Report; className?: string }) {
  const { t } = useTranslation()
  const [series, setSeries] = useState<'followUps' | 'added'>('followUps')
  const { unit } = report.period
  const data = report.trend.map((b) => ({
    label: formatBucket(b.start, unit, true),
    title: formatBucket(b.start, unit),
    followUps: b.followUps,
    added: b.added,
  }))
  const activeColor = series === 'followUps' ? 'var(--chart-2)' : 'var(--chart-3)'
  const activeTotal = report.totals[series].current.toLocaleString()

  return (
    <Card className={cn('min-w-0', className)}>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-baseline gap-2">
            <CardTitle>{t('dashboard.activityTitle')}</CardTitle>
            <span className="text-sm font-semibold text-muted-foreground tabular-nums">{activeTotal}</span>
          </div>
          <div className="flex items-center gap-2">
            <LegendItem color={activeColor} label={t(`reports.${series}`)} />
            <span className="text-xs text-muted-foreground">· {t(PER[unit])}</span>
          </div>
        </div>
        <ToggleGroup
          type="single"
          size="sm"
          spacing={1}
          value={series}
          onValueChange={(v) => {
            if (v) setSeries(v as 'followUps' | 'added')
          }}
          className="w-full rounded-lg border bg-field p-0.5 text-muted-foreground sm:w-fit print:hidden"
        >
          <ToggleGroupItem value="followUps" className="flex-1 rounded-md px-2.5 text-xs sm:flex-none">
            {t('reports.followUps')}
          </ToggleGroupItem>
          <ToggleGroupItem value="added" className="flex-1 rounded-md px-2.5 text-xs sm:flex-none">
            {t('reports.added')}
          </ToggleGroupItem>
        </ToggleGroup>
      </CardHeader>
      <CardContent>
        <ActivityTrendChart data={data} series={series} height={260} />
      </CardContent>
    </Card>
  )
}

/** Donut breakdown card for compact categorical distributions (type, grade). */
export function DonutBreakdownCard({
  report,
  by,
  ownerId,
  compact = false,
  className,
}: {
  report: Report
  by: Dimension
  ownerId?: string
  compact?: boolean
  className?: string
}) {
  const { t } = useTranslation()
  const { head, other } = summarizeSlices(report.breakdown[by], 6)
  const slices: DonutSlice[] = [
    ...head.map((s) => ({
      key: s.id ?? '',
      label: sliceLabel(s, by, t),
      value: s.total,
      added: s.added,
      addedBefore: s.addedBefore,
      to: s.id ? `/customers${qs({ [FILTER[by]]: s.id, ownerId })}` : undefined,
    })),
    ...(other && other.total > 0
      ? [{ key: 'other', label: t('reports.other'), value: other.total, added: other.added, addedBefore: other.addedBefore }]
      : []),
  ]

  return (
    <Card className={cn('min-w-0', className)}>
      <CardHeader>
        <CardTitle>{t(`reports.by.${by}`)}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col justify-center">
        <DonutBreakdown slices={slices} totalLabel={t('reports.customers')} compact={compact} />
      </CardContent>
    </Card>
  )
}

/** Horizontal ranked breakdown card with share %, new count, and delta. */
export function BreakdownCard({
  report,
  by,
  ownerId,
  compare,
  className,
}: {
  report: Report
  by: Dimension
  ownerId?: string
  compare?: boolean
  className?: string
}) {
  const { t } = useTranslation()
  const { head, other } = summarizeSlices(report.breakdown[by], MAX_BARS)
  const rows: RankedBar[] = [
    ...head.map((s) => ({
      key: s.id ?? '',
      label: sliceLabel(s, by, t),
      to: s.id ? `/customers${qs({ [FILTER[by]]: s.id, ownerId })}` : undefined,
      value: s.total,
      added: s.added,
      addedBefore: s.addedBefore,
    })),
    ...(other ? [{ key: 'other', label: t('reports.other'), value: other.total, added: other.added, addedBefore: other.addedBefore }] : []),
  ]

  return (
    <Card className={cn('min-w-0', className)}>
      <CardHeader>
        <CardTitle>{t(`reports.by.${by}`)}</CardTitle>
      </CardHeader>
      <CardContent>
        <RankedBarList rows={rows} color={DIMENSION_COLORS[by]} showCompare={compare} />
      </CardContent>
    </Card>
  )
}

/** Customers waiting longest for a follow-up. */
export function QuietCard({
  report,
  ownerId,
  limit = 10,
  columns = 1,
  className,
}: {
  report: Report
  ownerId?: string
  limit?: number
  columns?: 1 | 2
  className?: string
}) {
  const { t } = useTranslation()
  const days = report.period.quietDays
  const items = report.quiet.slice(0, limit)
  return (
    <Card className={cn('min-w-0', className)}>
      <CardHeader>
        <div className="flex items-center gap-2">
          <CardTitle>{t('reports.quietTitle')}</CardTitle>
          {report.totals.quiet > 0 && (
            <Badge className="bg-tone-amber text-tone-amber-fg tabular-nums">{report.totals.quiet.toLocaleString()}</Badge>
          )}
        </div>
        <CardDescription>{t('reports.quietDescription', { days })}</CardDescription>
        {report.quiet.length > 0 && (
          <CardAction className="print:hidden">
            <Button variant="ghost" size="sm" asChild>
              <Link to={quietLink(ownerId)}>
                {t('reports.viewAll')}
                <ArrowRightIcon data-icon="inline-end" />
              </Link>
            </Button>
          </CardAction>
        )}
      </CardHeader>
      <CardContent>
        {!items.length ? (
          <ListEmpty icon={CheckCircle2Icon} title={t('reports.quietEmpty', { days })} />
        ) : (
          <ul className={cn(columns === 2 ? 'grid gap-x-6 sm:grid-cols-2' : 'flex flex-col divide-y')}>
            {items.map((c, i) => {
              const lastSingle = i === items.length - 1
              const hideSmBottom = columns === 2 && (items.length % 2 === 0 ? i >= items.length - 2 : lastSingle)
              return (
                <li key={c.id} className={cn('flex items-center gap-3 py-2.5', columns === 2 && 'border-b last:border-b-0', hideSmBottom && 'sm:border-b-0')}>
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <Link to={`/customers/${c.id}`} className="truncate font-medium text-foreground hover:text-primary hover:underline">
                      {c.name}
                    </Link>
                    <span className="truncate text-xs text-muted-foreground">
                      {c.code} · {c.owner.name}
                    </span>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-tone-amber px-2 py-0.5 text-xs font-medium text-tone-amber-fg tabular-nums">
                    <AlarmClockIcon className="size-3" />
                    {formatRelative(c.lastActivityAt)}
                  </span>
                </li>
              )
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}
