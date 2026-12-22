import { describe, expect, it } from 'vitest'
import { initials, safeRedirect } from './user'

describe('safeRedirect', () => {
  it('keeps paths inside the app', () => {
    expect(safeRedirect('/customers?status=POOL')).toBe('/customers?status=POOL')
  })
  it('refuses anything that leaves the app', () => {
    for (const bad of [null, '', 'https://evil.com', '//evil.com', '/\\evil.com', 'javascript:alert(1)']) {
      expect(safeRedirect(bad)).toBe('/')
    }
  })
})

describe('initials', () => {
  it('uses the first letters of a Latin name, the family name of a Chinese one, else the email', () => {
    expect(initials({ name: 'Vraj Patel', email: 'v@x.com' })).toBe('VP')
    expect(initials({ name: '王小明', email: 'w@x.com' })).toBe('王')
    expect(initials({ name: null, email: 'sales.team@x.com' })).toBe('ST')
  })
})
