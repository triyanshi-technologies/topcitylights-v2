import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { api } from '@/lib/api'
import type { NoteKind } from '@/lib/customers'
import { dayOf, qs } from '@/lib/format'

/** Shapes from server/src/reports. */
export interface Change {
  current: number
  previous: number
}
export interface Slice {
  id: string | null
  name: string | null
  total: number
  added: number
  addedBefore: number
}
export interface Bucket {
  start: string
  added: number
  followUps: number
}
/** `previous` and `before` are the period it is compared with, whichever dates that has. */
export interface Report {
  period: { from: string; to: string; previousFrom: string; previousTo: string; unit: 'day' | 'week' | 'month'; quietDays: number }
  totals: { customers: number; quiet: number; added: Change; followUps: Change; contacted: Change }
  trend: Bucket[]
  previousTrend: Bucket[]
  kinds: ({ kind: NoteKind } & Change)[]
  breakdown: Record<'type' | 'source' | 'grade' | 'businessType' | 'country', Slice[]>
  team: {
    id: string | null
    name: string | null
    customers: number
    added: number
    addedBefore: number
    quiet: number
    kinds: Partial<Record<NoteKind, number>>
    followUps: number
    followUpsBefore: number
  }[]
  products: { id: string; name: string; sku: string; customers: number; added: number; addedBefore: number }[]
  quiet: { id: string; code: string; name: string; lastActivityAt: string; owner: { id: string; name: string } }[]
}

export interface Range {
  from: string
  to: string
}

export const PRESETS = ['last30', 'last90', 'thisMonth', 'lastMonth', 'thisYear', 'last12Months'] as const
export type Preset = (typeof PRESETS)[number]

export function presetRange(preset: Preset, today = new Date()): Range {
  const [y, m, d] = [today.getFullYear(), today.getMonth(), today.getDate()]
  const range = (from: Date, to = today) => ({ from: dayOf(from), to: dayOf(to) })
  switch (preset) {
    case 'last30':
      return range(new Date(y, m, d - 29))
    case 'last90':
      return range(new Date(y, m, d - 89))
    case 'thisMonth':
      return range(new Date(y, m, 1))
    case 'lastMonth':
      return range(new Date(y, m - 1, 1), new Date(y, m, 0))
    case 'thisYear':
      return range(new Date(y, 0, 1))
    case 'last12Months':
      return range(new Date(y, m - 11, 1))
  }
}

/** The same days a year earlier; 29 February becomes the 28th. */
export function yearBefore({ from, to }: Range): Range {
  const back = (day: string) => `${Number(day.slice(0, 4)) - 1}${day.slice(4)}`.replace('-02-29', '-02-28')
  return { from: back(from), to: back(to) }
}

export const daysIn = ({ from, to }: Range) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1

/** `compare` is any other period; without it the server takes the equally long one just before. While another period loads, the old figures stay on screen. Under the customers key, so a saved customer refreshes them. */
export function useReport(range: Range, { compare, ownerId, enabled = true }: { compare?: Range; ownerId?: string; enabled?: boolean } = {}) {
  const path = `/reports/summary${qs({ ...range, compareFrom: compare?.from, compareTo: compare?.to, ownerId })}`
  return useQuery({
    queryKey: ['customers', 'report', path],
    queryFn: ({ signal }) => api.get<Report>(path, signal),
    placeholderData: keepPreviousData,
    enabled,
  })
}

/** The customer list, longest without activity first. */
export const quietLink = (ownerId?: string) => `/customers${qs({ sort: 'lastActivity', dir: 'asc', ownerId })}`

/** The top of a chart's axis: a round, even number, so half of it is whole too. */
export function niceMax(max: number) {
  const power = 10 ** Math.floor(Math.log10(Math.max(1, max)))
  return [1, 2, 4, 6, 8, 10].map((n) => n * power).find((n) => n >= max && n % 2 === 0)!
}

export type Cell = string | number

/** CSV for Excel: the BOM keeps Chinese readable; text a spreadsheet would run as a formula gets a leading '. */
export function toCsv(rows: Cell[][]) {
  const cell = (v: Cell) => {
    const s = typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? `'${v}` : String(v)
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  return `\uFEFF${rows.map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`
}
