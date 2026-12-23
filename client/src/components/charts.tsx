import { ArrowDownRightIcon, ArrowUpRightIcon, MinusIcon, type LucideIcon } from 'lucide-react'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  XAxis,
  YAxis,
} from 'recharts'
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from '@/components/ui/chart'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import type { Change } from '@/lib/reports'
import { CHART_COLORS, CHART_COMPARE_COLOR, TONES, type Tone } from '@/lib/tone'
import { cn } from '@/lib/utils'

/** Format a signed difference and optional percentage against `previous`. */
function calcDelta(current: number, previous: number) {
  const diff = current - previous
  const pct = previous > 0 ? Math.round((diff / previous) * 100) : null
  return { diff, pct }
}

/** Compact delta pill used inside stat tiles and breakdown tables. */
export function DeltaBadge({
  current,
  previous,
  showPercent = true,
  className,
}: {
  current: number
  previous: number
  showPercent?: boolean
  className?: string
}) {
  const { diff, pct } = calcDelta(current, previous)
  const Icon = diff > 0 ? ArrowUpRightIcon : diff < 0 ? ArrowDownRightIcon : MinusIcon
  const sign = diff > 0 ? '+' : diff < 0 ? '−' : ''
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[11px] leading-tight font-medium tabular-nums',
        diff > 0 && 'bg-tone-green text-tone-green-fg',
        diff < 0 && 'bg-tone-rose text-tone-rose-fg',
        diff === 0 && 'bg-muted text-muted-foreground',
        className,
      )}
    >
      <Icon className="size-3 shrink-0" />
      <span>
        {sign}
        {Math.abs(diff).toLocaleString()}
      </span>
      {showPercent && pct !== null && diff !== 0 && (
        <span className="opacity-85">
          ({sign}
          {Math.abs(pct)}%)
        </span>
      )}
    </span>
  )
}

/** Clean white KPI card with tinted icon chip, tabular numeral, and delta badge (prior count in tooltip). */
export function StatTile({
  label,
  value,
  change,
  note,
  icon: Icon,
  tone,
  to,
}: {
  label: string
  value: number
  change?: Change
  note?: string
  icon: LucideIcon
  tone: Tone
  to?: string
}) {
  const { t } = useTranslation()
  const body = (
    <>
      <div className="flex items-start justify-between gap-2">
        <span className="truncate text-xs font-medium text-muted-foreground">{label}</span>
        <span className={cn('flex size-8 shrink-0 items-center justify-center rounded-lg border', TONES[tone].soft, TONES[tone].icon)}>
          <Icon className="size-4" />
        </span>
      </div>
      <div className="text-xl font-semibold tracking-tight text-foreground tabular-nums sm:text-2xl">{value.toLocaleString()}</div>
      <div className="mt-auto flex min-h-5 flex-wrap items-center gap-1.5">
        {change ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <span className="inline-flex cursor-default items-center gap-1.5">
                <DeltaBadge current={change.current} previous={change.previous} />
                {change.current === change.previous && (
                  <span className="text-xs text-muted-foreground">{t('reports.noChange')}</span>
                )}
              </span>
            </TooltipTrigger>
            <TooltipContent>{t('reports.previousValue', { value: change.previous.toLocaleString() })}</TooltipContent>
          </Tooltip>
        ) : note ? (
          <span className="text-xs text-muted-foreground">{note}</span>
        ) : null}
      </div>
    </>
  )
  const box = 'flex h-full min-w-0 flex-col gap-2 rounded-xl border bg-card p-3.5 sm:p-4'
  return to ? (
    <Link
      to={to}
      className={cn(box, 'transition-all outline-none hover:border-ring/50 hover:shadow-sm focus-visible:ring-2 focus-visible:ring-ring')}
    >
      {body}
    </Link>
  ) : (
    <div className={box}>{body}</div>
  )
}

export interface Point {
  /** Short axis tick label. */
  label: string
  /** Full readable date/range label in tooltip. */
  title: string
  value: number
}

/**
 * Single measure over time rendered with Recharts.
 * Uses a crisp BarChart for sparse periods (<= 7 buckets) and a smooth AreaChart for denser trends.
 */
export function TrendChart({
  name,
  points,
  color = 'var(--chart-1)',
  compare,
  height = 240,
}: {
  name: string
  points: Point[]
  color?: string
  compare?: { name: string; previous: string; points: Point[] }
  height?: number
}) {
  const { t } = useTranslation()
  const rawId = useId()
  const gradId = `trend-${rawId.replace(/:/g, '')}`

  const len = Math.max(points.length, compare?.points.length ?? 0)
  const data = Array.from({ length: len }, (_, i) => ({
    label: points[i]?.label ?? compare?.points[i]?.label ?? '',
    title: points[i]?.title ?? '',
    previousTitle: compare?.points[i]?.title ?? '',
    current: points[i]?.value ?? 0,
    previous: compare?.points[i]?.value ?? 0,
  }))

  const hasData = data.some((d) => d.current > 0 || (compare && d.previous > 0))
  if (!hasData) {
    return (
      <div className="flex items-center justify-center text-sm text-muted-foreground" style={{ height }}>
        {t('reports.nothing')}
      </div>
    )
  }

  const config: ChartConfig = {
    current: { label: compare?.name ?? name, color },
    ...(compare ? { previous: { label: compare.previous, color: CHART_COMPARE_COLOR } } : {}),
  }

  const useBars = len <= 7
  const showDots = len <= 12

  return (
    <ChartContainer config={config} className="aspect-auto w-full" style={{ height }}>
      {useBars ? (
        <BarChart aria-label={name} data={data} margin={{ top: 8, right: 8, left: -16, bottom: 0 }} barGap={4}>
          <CartesianGrid vertical={false} strokeDasharray="3 3" />
          <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} />
          <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={40} />
          <ChartTooltip
            cursor={{ fill: 'var(--muted)', opacity: 0.6 }}
            content={
              <ChartTooltipContent
                labelFormatter={(_, payload) => {
                  const row = payload?.[0]?.payload as (typeof data)[number] | undefined
                  if (!row) return null
                  if (compare && row.previousTitle && row.previousTitle !== row.title) {
                    return `${row.title || '—'} / ${row.previousTitle}`
                  }
                  return row.title || row.label
                }}
              />
            }
          />
          <Bar dataKey="current" fill="var(--color-current)" radius={[4, 4, 0, 0]} maxBarSize={32} />
          {compare && <Bar dataKey="previous" fill="var(--color-previous)" radius={[4, 4, 0, 0]} maxBarSize={32} />}
        </BarChart>
      ) : (
        <AreaChart aria-label={name} data={data} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="var(--color-current)" stopOpacity={0.22} />
              <stop offset="95%" stopColor="var(--color-current)" stopOpacity={0.01} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} strokeDasharray="3 3" />
          <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} minTickGap={24} />
          <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={40} />
          <ChartTooltip
            cursor={{ stroke: 'var(--border)', strokeWidth: 1, strokeDasharray: '3 3' }}
            content={
              <ChartTooltipContent
                labelFormatter={(_, payload) => {
                  const row = payload?.[0]?.payload as (typeof data)[number] | undefined
                  if (!row) return null
                  if (compare && row.previousTitle && row.previousTitle !== row.title) {
                    return `${row.title || '—'} / ${row.previousTitle}`
                  }
                  return row.title || row.label
                }}
              />
            }
          />
          {compare && (
            <Area
              type="monotone"
              dataKey="previous"
              stroke="var(--color-previous)"
              strokeWidth={1.75}
              strokeDasharray="4 4"
              fill="transparent"
              dot={false}
              activeDot={{ r: 3.5, strokeWidth: 0 }}
            />
          )}
          <Area
            type="monotone"
            dataKey="current"
            stroke="var(--color-current)"
            strokeWidth={2}
            fill={`url(#${gradId})`}
            dot={showDots ? { r: 3, fill: 'var(--color-current)', strokeWidth: 0 } : false}
            activeDot={{ r: 4.5, stroke: 'var(--card)', strokeWidth: 2 }}
          />
        </AreaChart>
      )}
    </ChartContainer>
  )
}

/** Single-series activity trend chart for the dashboard (Follow-ups or New customers). */
export function ActivityTrendChart({
  data,
  series,
  height = 264,
}: {
  data: { label: string; title: string; followUps: number; added: number }[]
  series: 'followUps' | 'added'
  height?: number
}) {
  const { t } = useTranslation()
  const rawId = useId()
  const gradId = `act-${series}-${rawId.replace(/:/g, '')}`

  const hasData = data.some((d) => d[series] > 0)

  if (!hasData) {
    return (
      <div className="flex items-center justify-center text-sm text-muted-foreground" style={{ height }}>
        {t('reports.nothing')}
      </div>
    )
  }

  const config: ChartConfig = {
    followUps: { label: t('reports.followUps'), color: 'var(--chart-2)' },
    added: { label: t('reports.added'), color: 'var(--chart-3)' },
  }
  const colorVar = series === 'followUps' ? 'var(--color-followUps)' : 'var(--color-added)'

  return (
    <ChartContainer config={config} className="aspect-auto w-full" style={{ height }}>
      <AreaChart aria-label={t(`reports.${series}`)} data={data} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor={colorVar} stopOpacity={0.22} />
            <stop offset="95%" stopColor={colorVar} stopOpacity={0.01} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} strokeDasharray="3 3" />
        <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} minTickGap={24} />
        <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={40} />
        <ChartTooltip
          cursor={{ stroke: 'var(--border)', strokeWidth: 1, strokeDasharray: '3 3' }}
          content={
            <ChartTooltipContent
              labelFormatter={(_, payload) => {
                const row = payload?.[0]?.payload as (typeof data)[number] | undefined
                return row?.title ?? row?.label ?? null
              }}
            />
          }
        />
        <Area
          type="monotone"
          dataKey={series}
          stroke={colorVar}
          strokeWidth={2}
          fill={`url(#${gradId})`}
          dot={false}
          activeDot={{ r: 4.5, stroke: 'var(--card)', strokeWidth: 2 }}
        />
      </AreaChart>
    </ChartContainer>
  )
}

export interface DonutSlice {
  key: string
  label: string
  value: number
  color?: string
  to?: string
  added?: number
  addedBefore?: number
}

/** Donut ring with interactive center readout (no sliding tooltip overlay) and synced clickable legend. */
export function DonutBreakdown({
  slices,
  totalLabel,
  showAdded = false,
  compact = false,
}: {
  slices: DonutSlice[]
  totalLabel: string
  showAdded?: boolean
  compact?: boolean
}) {
  const { t } = useTranslation()
  const [activeIndex, setActiveIndex] = useState<number | null>(null)
  const nonZero = slices.filter((s) => s.value > 0)
  const total = nonZero.reduce((n, s) => n + s.value, 0)

  if (!total) {
    return <p className="flex h-48 items-center justify-center text-sm text-muted-foreground">{t('reports.nothing')}</p>
  }

  const colored = nonZero.map((s, i) => ({
    ...s,
    fill: s.color ?? (s.key === 'other' || s.key === '' ? CHART_COMPARE_COLOR : CHART_COLORS[i % CHART_COLORS.length]),
    pct: Math.round((s.value / total) * 100),
  }))

  const active = activeIndex === null ? null : (colored[activeIndex] ?? null)
  const config: ChartConfig = Object.fromEntries(colored.map((s) => [s.key || 'unset', { label: s.label, color: s.fill }]))

  return (
    <div className={cn('flex flex-col items-center gap-4', !compact && 'sm:flex-row sm:items-center sm:gap-6')}>
      <div className={cn('relative shrink-0', compact ? 'size-40 sm:size-44' : 'size-40 sm:size-48')}>
        {/* The list beside it has every slice with its number. */}
        <ChartContainer aria-hidden config={config} className="aspect-square size-full">
          <PieChart accessibilityLayer={false} onMouseLeave={() => setActiveIndex(null)}>
            <Pie
              data={colored}
              dataKey="value"
              nameKey="label"
              innerRadius="64%"
              outerRadius="90%"
              paddingAngle={colored.length > 1 ? 2 : 0}
              cornerRadius={3}
              strokeWidth={0}
              rootTabIndex={-1}
              onMouseEnter={(_, index) => setActiveIndex(index)}
            >
              {colored.map((s, i) => (
                <Cell
                  key={s.key || 'unset'}
                  fill={s.fill}
                  fillOpacity={activeIndex === null || activeIndex === i ? 1 : 0.32}
                  style={{ transition: 'fill-opacity 150ms ease', cursor: 'pointer' }}
                />
              ))}
            </Pie>
          </PieChart>
        </ChartContainer>
        <div
          key={active ? active.key || 'unset' : 'total'}
          className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-4 text-center animate-in fade-in-0 duration-150"
        >
          <span className="text-xl font-semibold tracking-tight text-foreground tabular-nums">
            {(active ? active.value : total).toLocaleString()}
          </span>
          {active ? (
            <>
              <span className="max-w-full truncate text-[11px] font-medium text-foreground/80">{active.label}</span>
              <span className="text-[10px] font-medium text-muted-foreground tabular-nums">{active.pct}%</span>
            </>
          ) : (
            <span className="text-[11px] text-muted-foreground">{totalLabel}</span>
          )}
        </div>
      </div>

      <ul className="flex w-full min-w-0 flex-1 flex-col gap-0.5" onMouseLeave={() => setActiveIndex(null)}>
        {colored.map((s, i) => {
          const isActive = activeIndex === i
          const isDimmed = activeIndex !== null && !isActive
          const content = (
            <>
              <span
                className="size-2.5 shrink-0 rounded-[3px] transition-transform duration-150 print:[print-color-adjust:exact]"
                style={{ backgroundColor: s.fill, transform: isActive ? 'scale(1.15)' : undefined }}
              />
              <span className="min-w-0 flex-1 truncate text-sm text-foreground">{s.label}</span>
              <span className="shrink-0 text-sm font-medium text-foreground tabular-nums">{s.value.toLocaleString()}</span>
              <span className="w-9 shrink-0 text-right text-xs text-muted-foreground tabular-nums">{s.pct}%</span>
              {showAdded && (
                <span className="w-12 shrink-0 text-right text-xs text-tone-green-fg tabular-nums">
                  {s.added ? `+${s.added.toLocaleString()}` : '—'}
                </span>
              )}
            </>
          )
          const rowClass = cn(
            'flex items-center gap-2.5 rounded-md px-2 py-1.5 transition-all duration-150',
            isActive && 'bg-row-hover',
            isDimmed && 'opacity-60',
          )
          return (
            <li
              key={s.key || 'unset'}
              onMouseEnter={() => setActiveIndex(i)}
            >
              {s.to ? (
                <Link
                  to={s.to}
                  onFocus={() => setActiveIndex(i)}
                  onBlur={() => setActiveIndex(null)}
                  className={cn(rowClass, 'hover:bg-row-hover')}
                >
                  {content}
                </Link>
              ) : (
                <div className={rowClass}>{content}</div>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

export interface RankedBar {
  key: string
  label: React.ReactNode
  hint?: string
  to?: string
  value: number
  /** Newly added in period. */
  added?: number
  /** Newly added in compared period. */
  addedBefore?: number
}

/** Ranked horizontal progress bars with share %, optional new count, and delta. */
export function RankedBarList({
  rows,
  color = 'var(--chart-1)',
  showCompare = false,
  maxValue,
  totalValue,
}: {
  rows: RankedBar[]
  color?: string
  showCompare?: boolean
  /** Override scaling max when displaying a single paginated slice. */
  maxValue?: number
  /** Override denominator for share % when displaying a single paginated slice. */
  totalValue?: number
}) {
  const { t } = useTranslation()
  if (!rows.length) {
    return <p className="py-8 text-center text-sm text-muted-foreground">{t('reports.nothing')}</p>
  }
  const max = Math.max(1, maxValue ?? Math.max(...rows.map((r) => r.value)))
  const total = Math.max(1, totalValue ?? rows.reduce((n, r) => n + r.value, 0))

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-end gap-2 px-1.5 pb-1 text-[11px] font-medium text-muted-foreground sm:gap-3 sm:px-2">
        <span className="mr-auto">{t('reports.share')}</span>
        <span className="w-10 text-right sm:w-12">{t('reports.total')}</span>
        <span className="w-8 text-right sm:w-9">%</span>
        <span className="w-9 text-right sm:w-10">{t('reports.new')}</span>
        {showCompare && <span className="hidden w-14 text-right sm:inline">{t('reports.change')}</span>}
      </div>
      <ul className="flex flex-col gap-0.5">
        {rows.map((r) => {
          const share = Math.round((r.value / total) * 100)
          const width = `${Math.max(r.value > 0 ? 2 : 0, (r.value / max) * 100)}%`
          const inner = (
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center gap-2 sm:gap-3">
                <div className="flex min-w-0 flex-1 items-baseline gap-2">
                  <span className="truncate text-sm font-medium text-foreground">{r.label}</span>
                  {r.hint && <span className="hidden shrink-0 text-xs text-muted-foreground sm:inline">{r.hint}</span>}
                </div>
                <span className="w-10 shrink-0 text-right text-sm font-semibold text-foreground tabular-nums sm:w-12">{r.value.toLocaleString()}</span>
                <span className="w-8 shrink-0 text-right text-xs text-muted-foreground tabular-nums sm:w-9">{share}%</span>
                <span className={cn('w-9 shrink-0 text-right text-xs tabular-nums sm:w-10', (r.added ?? 0) > 0 ? 'font-medium text-tone-green-fg' : 'text-muted-foreground')}>
                  {(r.added ?? 0) > 0 ? `+${r.added!.toLocaleString()}` : '0'}
                </span>
                {showCompare && (
                  <span className="hidden w-14 shrink-0 justify-end sm:flex">
                    <DeltaBadge current={r.added ?? 0} previous={r.addedBefore ?? 0} showPercent={false} />
                  </span>
                )}
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full transition-all duration-300 print:[print-color-adjust:exact]"
                  style={{ width, backgroundColor: color }}
                />
              </div>
            </div>
          )
          return (
            <li key={r.key}>
              {r.to ? (
                <Link to={r.to} className="block rounded-lg px-1.5 py-2 transition-colors hover:bg-row-hover sm:px-2">
                  {inner}
                </Link>
              ) : (
                <div className="px-1.5 py-2 sm:px-2">{inner}</div>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/** Grouped bar chart comparing follow-ups by kind (Note, Call, Meeting, Visit) against the compared period. */
export function KindsChart({
  data,
  currentLabel,
  previousLabel,
  height = 240,
}: {
  data: { kind: string; label: string; current: number; previous: number }[]
  currentLabel: string
  previousLabel: string
  height?: number
}) {
  const { t } = useTranslation()
  if (!data.some((d) => d.current > 0 || d.previous > 0)) {
    return (
      <div className="flex items-center justify-center text-sm text-muted-foreground" style={{ height }}>
        {t('reports.nothing')}
      </div>
    )
  }

  const config: ChartConfig = {
    current: { label: currentLabel, color: 'var(--chart-2)' },
    previous: { label: previousLabel, color: CHART_COMPARE_COLOR },
  }

  return (
    <ChartContainer config={config} className="aspect-auto w-full" style={{ height }}>
      <BarChart aria-label={t('reports.byKind')} data={data} margin={{ top: 8, right: 8, left: -16, bottom: 0 }} barGap={6}>
        <CartesianGrid vertical={false} strokeDasharray="3 3" />
        <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} />
        <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={40} />
        <ChartTooltip cursor={{ fill: 'var(--muted)', opacity: 0.6 }} content={<ChartTooltipContent />} />
        <Bar dataKey="current" fill="var(--color-current)" radius={[4, 4, 0, 0]} maxBarSize={28} />
        <Bar dataKey="previous" fill="var(--color-previous)" radius={[4, 4, 0, 0]} maxBarSize={28} />
      </BarChart>
    </ChartContainer>
  )
}

/** Stacked horizontal bar chart of team follow-ups broken down by kind. */
export function TeamActivityChart({
  rows,
  kindLabels,
}: {
  rows: { name: string; NOTE: number; CALL: number; MEETING: number; VISIT: number; total: number }[]
  kindLabels: Record<'NOTE' | 'CALL' | 'MEETING' | 'VISIT', string>
}) {
  const { t } = useTranslation()
  const active = rows.filter((r) => r.total > 0).slice(0, 12)
  if (!active.length) {
    return <p className="flex h-40 items-center justify-center text-sm text-muted-foreground">{t('reports.nothing')}</p>
  }

  const height = Math.max(200, active.length * 40 + 36)
  const config: ChartConfig = {
    NOTE: { label: kindLabels.NOTE, color: 'var(--chart-1)' },
    CALL: { label: kindLabels.CALL, color: 'var(--chart-2)' },
    MEETING: { label: kindLabels.MEETING, color: 'var(--chart-5)' },
    VISIT: { label: kindLabels.VISIT, color: 'var(--chart-4)' },
  }

  return (
    <ChartContainer config={config} className="aspect-auto w-full" style={{ height }}>
      <BarChart aria-label={t('reports.teamTitle')} data={active} layout="vertical" margin={{ top: 4, right: 16, left: 4, bottom: 0 }}>
        <CartesianGrid horizontal={false} strokeDasharray="3 3" />
        <XAxis type="number" allowDecimals={false} tickLine={false} axisLine={false} />
        <YAxis
          type="category"
          dataKey="name"
          tickLine={false}
          axisLine={false}
          width={96}
          tickFormatter={(v: string) => (v.length > 12 ? `${v.slice(0, 11)}…` : v)}
        />
        <ChartTooltip cursor={{ fill: 'var(--muted)', opacity: 0.6 }} content={<ChartTooltipContent />} />
        <Bar dataKey="NOTE" stackId="a" fill="var(--color-NOTE)" maxBarSize={22} />
        <Bar dataKey="CALL" stackId="a" fill="var(--color-CALL)" maxBarSize={22} />
        <Bar dataKey="MEETING" stackId="a" fill="var(--color-MEETING)" maxBarSize={22} />
        <Bar dataKey="VISIT" stackId="a" fill="var(--color-VISIT)" radius={[0, 4, 4, 0]} maxBarSize={22} />
      </BarChart>
    </ChartContainer>
  )
}

/** Horizontal bar chart showing top products by linked customers. */
export function ProductsBarChart({
  rows,
  onSelect,
}: {
  rows: { id: string; name: string; sku: string; customers: number }[]
  onSelect?: (id: string) => void
}) {
  const { t } = useTranslation()
  const top = rows.slice(0, 10)
  if (!top.length) {
    return <p className="flex h-40 items-center justify-center text-sm text-muted-foreground">{t('reports.nothing')}</p>
  }

  const height = Math.max(220, top.length * 36 + 32)
  const config: ChartConfig = {
    customers: { label: t('nav.customers'), color: 'var(--chart-1)' },
  }

  return (
    <ChartContainer config={config} className="aspect-auto w-full" style={{ height }}>
      <BarChart aria-label={t('reports.productsTitle')} data={top} layout="vertical" margin={{ top: 4, right: 16, left: 4, bottom: 0 }}>
        <CartesianGrid horizontal={false} strokeDasharray="3 3" />
        <XAxis type="number" allowDecimals={false} tickLine={false} axisLine={false} />
        <YAxis
          type="category"
          dataKey="name"
          tickLine={false}
          axisLine={false}
          width={116}
          tickFormatter={(v: string) => (v.length > 15 ? `${v.slice(0, 14)}…` : v)}
        />
        <ChartTooltip
          cursor={{ fill: 'var(--muted)', opacity: 0.6 }}
          content={
            <ChartTooltipContent
              labelFormatter={(_, payload) => {
                const row = payload?.[0]?.payload as (typeof top)[number] | undefined
                return row ? `${row.name} (${row.sku})` : null
              }}
            />
          }
        />
        <Bar
          dataKey="customers"
          fill="var(--color-customers)"
          radius={[0, 4, 4, 0]}
          maxBarSize={22}
          className={onSelect ? 'cursor-pointer' : undefined}
          onClick={(entry) => {
            if (onSelect && entry?.id) onSelect(String(entry.id))
          }}
        />
      </BarChart>
    </ChartContainer>
  )
}

/** Tiny inline legend dot + label used cleanly inside CardHeader actions. */
export function LegendItem({ color, label, dashed = false }: { color: string; label: string; dashed?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
      {dashed ? (
        <span className="inline-block w-3 border-t-2 border-dashed print:[print-color-adjust:exact]" style={{ borderColor: color }} />
      ) : (
        <span className="inline-block size-2.5 rounded-[3px] print:[print-color-adjust:exact]" style={{ backgroundColor: color }} />
      )}
      <span className="max-w-36 truncate">{label}</span>
    </span>
  )
}
