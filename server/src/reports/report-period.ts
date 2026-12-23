import { z } from 'zod';

const DAY = 86_400_000;
const MAX_DAYS = 5 * 366;
const ms = (day: string) => Date.parse(`${day}T00:00:00Z`);
const day = (t: number) => new Date(t).toISOString().slice(0, 10);
export const addDays = (d: string, n: number) => day(ms(d) + n * DAY);
const daysIn = (from: string, to: string) => Math.round((ms(to) - ms(from)) / DAY) + 1;

/** `from` and `to` are whole days in the company's timezone, both included. */
export const reportQuerySchema = z
  .object({ from: z.iso.date(), to: z.iso.date(), ownerId: z.uuid().optional() })
  .refine((q) => q.from <= q.to, { path: ['to'], message: 'Must not be before "from"' })
  .refine((q) => daysIn(q.from, q.to) <= MAX_DAYS, { path: ['from'], message: 'At most 5 years at a time' });
export type ReportQuery = z.infer<typeof reportQuerySchema>;

export type Unit = 'day' | 'week' | 'month';

/** The first day of the bucket, as Postgres date_trunc() gives it: weeks start on Monday. */
function truncate(d: string, unit: Unit) {
  if (unit === 'month') return `${d.slice(0, 8)}01`;
  if (unit === 'week') return addDays(d, -((new Date(ms(d)).getUTCDay() + 6) % 7));
  return d;
}

function next(d: string, unit: Unit) {
  if (unit !== 'month') return addDays(d, unit === 'week' ? 7 : 1);
  return `${addDays(d, 31).slice(0, 8)}01`;
}

/** The period, the equally long one just before it, and the chart's buckets (at most 60 or so). */
export function periodOf(from: string, to: string) {
  const days = daysIn(from, to);
  const unit: Unit = days <= 31 ? 'day' : days <= 184 ? 'week' : 'month';
  const starts: string[] = [];
  for (let d = truncate(from, unit); d <= to; d = next(d, unit)) starts.push(d);
  return { from, to, previousFrom: addDays(from, -days), previousTo: addDays(from, -1), unit, starts };
}
