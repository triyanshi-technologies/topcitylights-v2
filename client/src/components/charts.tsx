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

/** One measure over time. Hover, or the arrow keys, read a column; the same numbers are in the table below it. */
export function ColumnChart({ name, points }: { name: string; points: Point[] }) {
  const { t } = useTranslation()
  const [active, setActive] = useState<number | null>(null)
  const top = niceMax(Math.max(...points.map((p) => p.value)))
  const total = points.reduce((n, p) => n + p.value, 0)
  // About six labels, however many columns.
  const step = Math.ceil(points.length / 6)
  const shown = active === null ? undefined : points[active]

  if (!total) return <p className="flex h-48 items-center justify-center text-sm text-muted-foreground">{t('reports.nothing')}</p>
  return (
    <figure className="flex flex-col gap-2">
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
            aria-label={shown ? `${shown.title}: ${shown.value}` : `${name}: ${total}`}
            className="relative h-40 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
            onPointerLeave={() => setActive(null)}
            onBlur={() => setActive(null)}
            onKeyDown={(e) => {
              const move = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
              if (!move) return
              e.preventDefault()
              setActive((i) => Math.min(points.length - 1, Math.max(0, i === null ? (move > 0 ? 0 : points.length - 1) : i + move)))
            }}
          >
            <div className="absolute inset-0 flex flex-col justify-between" aria-hidden>
              <span className="border-t" />
              <span className="border-t" />
              <span className="border-t border-input" />
            </div>
            <div className="absolute inset-0 flex">
              {points.map((p, i) => (
                <div key={p.title} className="flex min-w-0 flex-1 items-end justify-center px-px" onPointerEnter={() => setActive(i)}>
                  <div
                    className={cn('w-full max-w-6 rounded-t-sm bg-primary transition-opacity print:[print-color-adjust:exact]', active !== null && active !== i && 'opacity-50')}
                    style={{ height: `${(p.value / top) * 100}%` }}
                  />
                </div>
              ))}
            </div>
            {shown && (
              <div
                className="pointer-events-none absolute bottom-full z-10 mb-1 flex -translate-x-1/2 flex-col rounded-md border bg-popover px-2.5 py-1.5 text-xs whitespace-nowrap shadow-md"
                style={{ left: `clamp(3.5rem, ${((active! + 0.5) / points.length) * 100}%, calc(100% - 3.5rem))` }}
              >
                <span className="text-sm font-semibold">{shown.value.toLocaleString()}</span>
                <span className="text-muted-foreground">{shown.title}</span>
              </div>
            )}
          </div>
          <div className="flex pt-1.5 text-xs text-muted-foreground" aria-hidden>
            {points.map((p, i) => (
              <span key={p.title} className="flex min-w-0 flex-1 justify-center whitespace-nowrap">
                {i % step === 0 && <span>{p.label}</span>}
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
              {points.map((p) => (
                <TableRow key={p.title}>
                  <TableCell className="py-1">{p.title}</TableCell>
                  <TableCell className="py-1 text-right tabular-nums">{p.value.toLocaleString()}</TableCell>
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
  /** A second number, in its own column. */
  extra?: number
}

/** Ranked bars in a table: the longest first, each with its number. */
export function BarTable({ columns, rows }: { columns: [label: string, value: string, extra?: string]; rows: Bar[] }) {
  const { t } = useTranslation()
  if (!rows.length) return <p className="py-8 text-center text-sm text-muted-foreground">{t('reports.nothing')}</p>
  const max = Math.max(1, ...rows.map((r) => r.value))
  return (
    <Table>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead className="h-8 pl-0 text-muted-foreground">{columns[0]}</TableHead>
          <TableHead className="w-2/5" aria-hidden />
          <TableHead className="h-8 text-right text-muted-foreground">{columns[1]}</TableHead>
          {columns[2] && <TableHead className="h-8 pr-0 text-right text-muted-foreground">{columns[2]}</TableHead>}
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
            {columns[2] && <TableCell className="py-1.5 pr-0 text-right text-muted-foreground tabular-nums">{(r.extra ?? 0).toLocaleString()}</TableCell>}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}
