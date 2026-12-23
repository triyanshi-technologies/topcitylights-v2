import { describe, expect, it } from 'vitest';
import { bucketsOf, periodOf, reportQuerySchema } from './report-period.js';

describe('periodOf', () => {
  it('compares with the equally long period before', () => {
    const p = periodOf({ from: '2026-03-01', to: '2026-03-31' });
    expect([p.previousFrom, p.previousTo, p.unit]).toEqual(['2026-01-29', '2026-02-28', 'day']);
    expect(bucketsOf(p.from, p.to, p.unit)).toHaveLength(31);
  });

  it('compares with any other period, both in the buckets of the longer one', () => {
    const p = periodOf({ from: '2026-12-01', to: '2026-12-23', compareFrom: '2025-01-01', compareTo: '2025-12-31' });
    expect([p.previousFrom, p.previousTo, p.unit]).toEqual(['2025-01-01', '2025-12-31', 'month']);
  });

  it('groups longer periods by week (from Monday) and month', () => {
    // 2026-12-23 is a Wednesday.
    expect(periodOf({ from: '2026-09-25', to: '2026-12-23' }).unit).toBe('week');
    expect(bucketsOf('2026-09-25', '2026-12-23', 'week').slice(0, 2)).toEqual(['2026-09-21', '2026-09-28']);
    expect(periodOf({ from: '2026-01-31', to: '2026-12-31' }).unit).toBe('month');
    const months = bucketsOf('2026-01-31', '2026-12-31', 'month');
    expect(months).toHaveLength(12);
    expect(months.slice(0, 3)).toEqual(['2026-01-01', '2026-02-01', '2026-03-01']);
  });

  it('refuses reversed, impossible and endless periods', () => {
    const ok = (from: string, to: string) => reportQuerySchema.safeParse({ from, to }).success;
    expect(ok('2026-01-01', '2026-01-01')).toBe(true);
    expect(ok('2026-01-02', '2026-01-01')).toBe(false);
    expect(ok('2026-02-30', '2026-03-01')).toBe(false);
    expect(ok('1900-01-01', '2026-01-01')).toBe(false);
    const compare = (c: object) => reportQuerySchema.safeParse({ from: '2026-01-01', to: '2026-01-31', ...c }).success;
    expect(compare({ compareFrom: '2024-01-01', compareTo: '2024-03-31' })).toBe(true);
    expect(compare({ compareFrom: '2024-01-01' })).toBe(false);
    expect(compare({ compareFrom: '2024-02-01', compareTo: '2024-01-01' })).toBe(false);
  });
});
