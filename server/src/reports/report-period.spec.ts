import { describe, expect, it } from 'vitest';
import { periodOf, reportQuerySchema } from './report-period.js';

describe('periodOf', () => {
  it('compares with the equally long period before', () => {
    const p = periodOf('2026-03-01', '2026-03-31');
    expect([p.previousFrom, p.previousTo, p.unit, p.starts.length]).toEqual(['2026-01-29', '2026-02-28', 'day', 31]);
  });

  it('groups longer periods by week (from Monday) and month', () => {
    // 2026-12-23 is a Wednesday.
    expect(periodOf('2026-09-25', '2026-12-23').starts.slice(0, 2)).toEqual(['2026-09-21', '2026-09-28']);
    const year = periodOf('2026-01-31', '2026-12-31');
    expect(year.unit).toBe('month');
    expect(year.starts).toHaveLength(12);
    expect(year.starts.slice(0, 3)).toEqual(['2026-01-01', '2026-02-01', '2026-03-01']);
  });

  it('refuses reversed, impossible and endless periods', () => {
    const ok = (from: string, to: string) => reportQuerySchema.safeParse({ from, to }).success;
    expect(ok('2026-01-01', '2026-01-01')).toBe(true);
    expect(ok('2026-01-02', '2026-01-01')).toBe(false);
    expect(ok('2026-02-30', '2026-03-01')).toBe(false);
    expect(ok('1900-01-01', '2026-01-01')).toBe(false);
  });
});
