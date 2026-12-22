import { describe, expect, it } from 'vitest'
import { matchScore } from './search'

describe('matchScore', () => {
  it('ranks starts-with above contains, and drops fuzzy matches', () => {
    expect(matchScore('indi', 'India', ['IN'])).toBe(1)
    expect(matchScore('indi', 'British Indian Ocean Territory')).toBe(0.5)
    expect(matchScore('indi', 'Iceland')).toBe(0)
  })

  it('matches keywords, ignores case and keeps everything for an empty search', () => {
    expect(matchScore('ae', 'United Arab Emirates', ['AE'])).toBe(1)
    expect(matchScore('ADMIN@', 'Admin', ['admin@example.com'])).toBe(1)
    expect(matchScore('  ', 'Anything')).toBe(1)
  })
})
