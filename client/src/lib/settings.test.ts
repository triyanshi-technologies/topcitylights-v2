import { describe, expect, it } from 'vitest'
import { formatCode } from './settings'

describe('formatCode', () => {
  it('pads to the minimum digits and never cuts a longer number', () => {
    expect(formatCode({ prefix: 'CUST-', suffix: '', minDigits: 4 }, 33)).toBe('CUST-0033')
    expect(formatCode({ prefix: 'TY', suffix: '-A', minDigits: 3 }, 12345)).toBe('TY12345-A')
  })
})
