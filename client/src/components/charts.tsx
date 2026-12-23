import { ArrowDownRightIcon, ArrowUpRightIcon, MinusIcon, type LucideIcon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { niceMax, type Change } from '@/lib/reports'
import { TONES, type Tone } from '@/lib/tone'
import { cn } from '@/lib/utils'

/** One number: what it is, how much, and how it changed since the period before (more is better). */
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
  const diff = change ? change.current - change.previous : 0
  const DiffIcon = diff > 0 ? ArrowUpRightIcon : diff < 0 ? ArrowDownRightIcon : MinusIcon
  const body = (
    <>
      <span className={cn('flex size-10 shrink-0 items-center justify-center rounded-lg bg-card', TONES[tone].icon)}>
        <Icon className="size-5" />
      </span>
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="text-sm text-muted-foreground">{label}</span>
        <span className="text-2xl font-semibold">{value.toLocaleString()}</span>
        {change && (
          <span className="flex flex-wrap items-center gap-x-1 text-xs text-muted-foreground">
            <span className={cn('flex items-center gap-0.5 font-medium', diff > 0 && 'text-tone-green-fg', diff < 0 && 'text-tone-rose-fg')}>
              <DiffIcon className="size-3.5" />
              {diff > 0 ? '+' : diff < 0 ? '−' : ''}
              {Math.abs(diff).toLocaleString()}
            </span>
            {t('reports.versus', { value: change.previous.toLocaleString() })}
          </span>
        )}
        {note && <span className="text-xs text-muted-foreground">{note}</span>}
      </span>
    </>
  )
  const box = cn('flex items-center gap-4 rounded-lg border p-4', TONES[tone].soft)
  return to ? (
    <Link to={to} className={cn(box, 'transition-shadow outline-none hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring')}>
      {body}
    </Link>
  ) : (
    <div className={box}>{body}</div>
  )
}

export interface Point {
  /** Under the axis. */
  label: string
  /** In the tooltip and the table. */
  title: string
  value: number
}

/**
 * One measure over time. Hover, or the arrow keys, read a column; the same numbers are in the table below it.
 * With `compare`, another period stands beside it in grey: first bucket next to first bucket, even if one is longer.
 */
export function ColumnChart({ name, points, compare }: { name: string; points: Point[]; compare?: { name: string; previous: string; points: Point[] } }) {
  const { t } = useTranslation()
  const [active, setActive] = useState<number | null>(null)
  const every = [...points, ...(compare?.points ?? [])]
  const top = niceMax(Math.max(...every.map((p) => p.value)))
  const total = points.reduce((n, p) => n + p.value, 0)
  const slots = Array.from({ length: Math.max(points.length, compare?.points.length ?? 0) }, (_, i) => [
    { point: points[i], color: 'bg-primary' },
    ...(compare ? [{ point: compare.points[i], color: 'bg-muted-foreground/60' }] : []),
  ])
  // About six labels, however many columns.
  const step = Math.ceil(slots.length / 6)
  const shown = active === null ? undefined : slots[active]?.filter((s) => s.point)

  if (!every.some((p) => p.value)) return <p className="flex h-48 items-center justify-center text-sm text-muted-foreground">{t('reports.nothing')}</p>
  return (
    <figure className="flex flex-col gap-2">
      {compare && (
        <figcaption className="flex flex-wrap gap-x-4 gap-y-1 pb-1 text-xs text-muted-foreground">
          {[
            { color: 'bg-primary', text: compare.name },
            { color: 'bg-muted-foreground/60', text: compare.previous },
          ].map((k) => (
            <span key={k.color} className="flex items-center gap-1.5">
              <span className={cn('size-2.5 rounded-xs print:[print-color-adjust:exact]', k.color)} />
              {k.text}
            </span>
          ))}
        </figcaption>
      )}
      <div className="flex gap-2">
        <div className="flex h-40 flex-col justify-between text-right text-xs leading-none text-muted-foreground tabular-nums" aria-hidden>
          {[top, top / 2, 0].map((n) => (
            <span key={n} className="-my-1.5 flex h-3 items-center justify-end">
              {n.toLocaleString()}
            </span>
          ))}
        </div>
        <div className="min-w-0 flex-1">
          <div
            role="img"
            tabIndex={0}
            aria-label={shown ? shown.map((s) => `${s.point!.title}: ${s.point!.value}`).join(', ') : `${name}: ${total}`}
            className="relative h-40 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
            onPointerLeave={() => setActive(null)}
            onBlur={() => setActive(null)}
            onKeyDown={(e) => {
              const move = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
              if (!move) return
              e.preventDefault()
              setActive((i) => Math.min(slots.length - 1, Math.max(0, i === null ? (move > 0 ? 0 : slots.length - 1) : i + move)))
            }}
          >
            <div className="absolute inset-0 flex flex-col justify-between" aria-hidden>
              <span className="border-t" />
              <span className="border-t" />
              <span className="border-t border-input" />
            </div>
            <div className="absolute inset-0 flex">
              {slots.map((slot, i) => (
                <div key={i} className="flex min-w-0 flex-1 items-end justify-center gap-px px-px" onPointerEnter={() => setActive(i)}>
                  {slot.map(({ point, color }) => (
                    <div
                      key={color}
                      className={cn('w-full max-w-6 rounded-t-sm transition-opacity print:[print-color-adjust:exact]', color, active !== null && active !== i && 'opacity-50')}
                      style={{ height: `${((point?.value ?? 0) / top) * 100}%` }}
                    />
                  ))}
                </div>
              ))}
            </div>
            {shown && (
              <div
                className="pointer-events-none absolute bottom-full z-10 mb-1 flex -translate-x-1/2 flex-col rounded-md border bg-popover px-2.5 py-1.5 text-xs whitespace-nowrap shadow-md"
                style={{ left: `clamp(3.5rem, ${((active! + 0.5) / slots.length) * 100}%, calc(100% - 3.5rem))` }}
              >
                {shown.map(({ point, color }) => (
                  <span key={color} className="flex items-center gap-1.5">
                    {compare && <span className={cn('size-2 rounded-xs', color)} />}
                    <span className="text-sm font-semibold">{point!.value.toLocaleString()}</span>
                    <span className="text-muted-foreground">{point!.title}</span>
                  </span>
                ))}
              </div>
            )}
          </div>
          <div className="flex pt-1.5 text-xs text-muted-foreground" aria-hidden>
            {slots.map((_, i) => (
              <span key={i} className="flex min-w-0 flex-1 justify-center whitespace-nowrap">
                {i % step === 0 && <span>{points[i]?.label}</span>}
              </span>
            ))}
          </div>
        </div>
      </div>
      <details className="text-sm print:hidden">
        <summary className="w-fit cursor-pointer text-xs text-muted-foreground select-none hover:text-foreground">{t('reports.asTable')}</summary>
        <div className="mt-2 max-h-48 overflow-y-auto rounded-lg border">
          <Table>
            <TableBody>
              {slots.map((slot, i) => (
                <TableRow key={i}>
                  {slot.flatMap(({ point, color }) => [
                    <TableCell key={color} className="py-1">
                      {point?.title}
                    </TableCell>,
                    <TableCell key={`${color}-value`} className="py-1 text-right tabular-nums">
                      {point?.value.toLocaleString()}
                    </TableCell>,
                  ])}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </details>
    </figure>
  )
}

export interface Bar {
  key: string
  label: React.ReactNode
  to?: string
  value: number
  /** More numbers, each in its own column. */
  extras?: number[]
}

/** Ranked bars in a table: the longest first, each with its number. */
export function BarTable({ columns, rows }: { columns: [label: string, value: string, ...extras: string[]]; rows: Bar[] }) {
  const { t } = useTranslation()
  if (!rows.length) return <p className="py-8 text-center text-sm text-muted-foreground">{t('reports.nothing')}</p>
  const max = Math.max(1, ...rows.map((r) => r.value))
  const [label, value, ...extras] = columns
  return (
    <Table>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead className="h-8 pl-0 text-muted-foreground">{label}</TableHead>
          <TableHead className="w-2/5" aria-hidden />
          <TableHead className="h-8 text-right text-muted-foreground">{value}</TableHead>
          {extras.map((x) => (
            <TableHead key={x} className="h-8 text-right text-muted-foreground last:pr-0">
              {x}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((r) => (
          <TableRow key={r.key} className="border-0 hover:bg-row-hover">
            <TableCell className="max-w-96 min-w-24 py-1.5 pl-0 whitespace-normal">
              {r.to ? (
                <Link to={r.to} className="hover:text-primary hover:underline">
                  {r.label}
                </Link>
              ) : (
                r.label
              )}
            </TableCell>
            <TableCell className="py-1.5" aria-hidden>
              <div className="h-3 rounded-r-sm bg-primary print:[print-color-adjust:exact]" style={{ width: `${(r.value / max) * 100}%` }} />
            </TableCell>
            <TableCell className="py-1.5 text-right font-medium tabular-nums">{r.value.toLocaleString()}</TableCell>
            {extras.map((x, i) => (
              <TableCell key={x} className="py-1.5 text-right text-muted-foreground tabular-nums last:pr-0">
                {(r.extras?.[i] ?? 0).toLocaleString()}
              </TableCell>
            ))}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}
