import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/api', () => ({ api: {} }))
vi.mock('@/i18n', () => ({ default: { resolvedLanguage: 'en' } }))
const { daysIn, niceMax, presetRange, toCsv, yearBefore } = await import('./reports')

describe('reports', () => {
  it('turns presets into whole days, across year ends', () => {
    const today = new Date(2026, 0, 15)
    expect(presetRange('last30', today)).toEqual({ from: '2025-12-17', to: '2026-01-15' })
    expect(presetRange('lastMonth', today)).toEqual({ from: '2025-12-01', to: '2025-12-31' })
    expect(presetRange('last12Months', today)).toEqual({ from: '2025-02-01', to: '2026-01-15' })
  })

  it('finds the same days last year', () => {
    expect(yearBefore({ from: '2028-02-01', to: '2028-02-29' })).toEqual({ from: '2027-02-01', to: '2027-02-28' })
    expect(daysIn({ from: '2028-02-01', to: '2028-03-01' })).toBe(30)
  })

  it('rounds the axis up to an even number', () => {
    expect([0, 1, 3, 9, 10, 11, 45, 250].map(niceMax)).toEqual([2, 2, 4, 10, 10, 20, 60, 400])
  })

  it('writes CSV that a spreadsheet opens safely', () => {
    expect(toCsv([['名称', 'n'], ['=1+1', 3], ['a "b", c', -2]])).toBe('\uFEFF名称,n\r\n\'=1+1,3\r\n"a ""b"", c",-2\r\n')
  })
})
