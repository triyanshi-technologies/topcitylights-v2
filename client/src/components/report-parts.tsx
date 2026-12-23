import { AlarmClockIcon, CheckCircle2Icon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { BarTable, ColumnChart, type Bar } from '@/components/charts'
import { ListEmpty } from '@/components/list-states'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { countryName, formatBucket, formatRange, formatRelative, qs } from '@/lib/format'
import { quietLink, type Bucket, type Report, type Slice } from '@/lib/reports'

/** The parts that the reports page and the dashboard share. */

const PER = { day: 'reports.perDay', week: 'reports.perWeek', month: 'reports.perMonth' } as const

export function TrendCard({ report, measure, compare }: { report: Report; measure: 'added' | 'followUps'; compare?: boolean }) {
  const { t } = useTranslation()
  const { unit, from, to, previousFrom, previousTo } = report.period
  const points = (buckets: Bucket[]) =>
    buckets.map((p) => ({ label: formatBucket(p.start, unit, true), title: formatBucket(p.start, unit), value: p[measure] }))
  const name = t(`reports.${measure}`)
  return (
    <Card>
      <CardHeader>
        <CardTitle>{name}</CardTitle>
        <CardDescription>{t(PER[unit])}</CardDescription>
      </CardHeader>
      <CardContent>
        <ColumnChart
          name={name}
          points={points(report.trend)}
          compare={compare ? { name: formatRange(from, to), previous: formatRange(previousFrom, previousTo), points: points(report.previousTrend) } : undefined}
        />
      </CardContent>
    </Card>
  )
}

/** Which filter of the customer list shows a slice's customers. */
const FILTER = { type: 'typeId', source: 'sourceId', grade: 'gradeId', businessType: 'businessTypeId', country: 'countryCode' } as const
export type Dimension = keyof typeof FILTER

const MAX_BARS = 10

export function BreakdownCard({ report, by, ownerId, compare, className }: { report: Report; by: Dimension; ownerId?: string; compare?: boolean; className?: string }) {
  const { t } = useTranslation()
  const slices = report.breakdown[by]
  // A long tail goes in one row; every value is in the download.
  const cut = slices.length > MAX_BARS ? MAX_BARS - 1 : slices.length
  const sum = (key: 'total' | 'added' | 'addedBefore') => slices.slice(cut).reduce((n, s) => n + s[key], 0)
  const label = (s: Slice) => (!s.id ? t('reports.notSet') : by === 'country' ? countryName(s.id) : (s.name ?? t('reports.unknown')))
  const rows: Bar[] = slices.slice(0, cut).map((s) => ({
    key: s.id ?? '',
    label: label(s),
    to: s.id ? `/customers${qs({ [FILTER[by]]: s.id, ownerId })}` : undefined,
    value: s.total,
    extras: [s.added, s.addedBefore],
  }))
  if (cut < slices.length) rows.push({ key: 'other', label: t('reports.other'), value: sum('total'), extras: [sum('added'), sum('addedBefore')] })
  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle>{t(`reports.by.${by}`)}</CardTitle>
      </CardHeader>
      <CardContent>
        <BarTable columns={[t(`customers.fields.${by}`), t('nav.customers'), t('reports.new'), ...(compare ? [t('reports.previous')] : [])]} rows={rows} />
      </CardContent>
    </Card>
  )
}

/** The customers nobody has touched for longest: whom to call next. */
export function QuietCard({ report, ownerId, limit = 10 }: { report: Report; ownerId?: string; limit?: number }) {
  const { t } = useTranslation()
  const days = report.period.quietDays
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('reports.quietTitle')}</CardTitle>
        <CardDescription>{t('reports.quietDescription', { days })}</CardDescription>
        {report.quiet.length > 0 && (
          <CardAction className="print:hidden">
            <Button variant="ghost" size="sm" asChild>
              <Link to={quietLink(ownerId)}>{t('reports.viewAll')}</Link>
            </Button>
          </CardAction>
        )}
      </CardHeader>
      <CardContent>
        {!report.quiet.length ? (
          <ListEmpty icon={CheckCircle2Icon} title={t('reports.quietEmpty', { days })} />
        ) : (
          <ul className="flex flex-col divide-y">
            {report.quiet.slice(0, limit).map((c) => (
              <li key={c.id} className="flex items-center gap-3 py-2">
                <div className="flex min-w-0 flex-1 flex-col">
                  <Link to={`/customers/${c.id}`} className="truncate font-medium hover:text-primary hover:underline">
                    {c.name}
                  </Link>
                  <span className="truncate text-xs text-muted-foreground">
                    {c.code} · {c.owner.name}
                  </span>
                </div>
                <span className="flex shrink-0 items-center gap-1 text-xs text-tone-amber-fg">
                  <AlarmClockIcon className="size-3.5" />
                  {formatRelative(c.lastActivityAt)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}
