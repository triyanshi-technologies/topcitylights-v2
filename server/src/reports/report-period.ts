import { z } from 'zod';

const DAY = 86_400_000;
const MAX_DAYS = 5 * 366;
const ms = (day: string) => Date.parse(`${day}T00:00:00Z`);
const day = (t: number) => new Date(t).toISOString().slice(0, 10);
export const addDays = (d: string, n: number) => day(ms(d) + n * DAY);
const daysIn = (from: string, to: string) => Math.round((ms(to) - ms(from)) / DAY) + 1;

/**
 * Whole days in the company's timezone, both ends included. The figures are compared with
 * `compareFrom`..`compareTo`: any other period, or without them the equally long one just before.
 */
export const reportQuerySchema = z
  .object({
    from: z.iso.date(),
    to: z.iso.date(),
    compareFrom: z.iso.date().optional(),
    compareTo: z.iso.date().optional(),
    ownerId: z.uuid().optional(),
  })
  .refine((q) => !q.compareFrom === !q.compareTo, { path: ['compareTo'], message: 'Send both compareFrom and compareTo, or neither' })
  .refine((q) => !q.compareFrom || !q.compareTo || q.compareFrom <= q.compareTo, {
    path: ['compareTo'],
    message: 'Must not be before "compareFrom"',
  })
  .refine((q) => !q.compareFrom || !q.compareTo || daysIn(q.compareFrom, q.compareTo) <= MAX_DAYS, {
    path: ['compareFrom'],
    message: 'At most 5 years at a time',
  })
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

/** The period, the one it is compared with, and the size of the chart's buckets (at most 60 or so): the same for both. */
export function periodOf({ from, to, compareFrom, compareTo }: Pick<ReportQuery, 'from' | 'to' | 'compareFrom' | 'compareTo'>) {
  const days = daysIn(from, to);
  const previousFrom = compareFrom ?? addDays(from, -days);
  const previousTo = compareTo ?? addDays(from, -1);
  const longest = Math.max(days, daysIn(previousFrom, previousTo));
  const unit: Unit = longest <= 31 ? 'day' : longest <= 184 ? 'week' : 'month';
  return { from, to, previousFrom, previousTo, unit };
}

/** The first day of every bucket that touches the period. */
export function bucketsOf(from: string, to: string, unit: Unit) {
  const starts: string[] = [];
  for (let d = truncate(from, unit); d <= to; d = next(d, unit)) starts.push(d);
  return starts;
}
