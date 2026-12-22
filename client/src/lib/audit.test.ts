import { describe, expect, it } from 'vitest'
import { recordName, visibleFields } from './audit'

describe('audit entries', () => {
  it('an update shows the changed fields, without bookkeeping columns', () => {
    expect(visibleFields({ before: { grade_id: 'a', updated_at: 'x' }, after: { grade_id: 'b', updated_at: 'y' } })).toEqual(['grade_id'])
  })

  it('a create or delete shows the fields that have a value', () => {
    expect(visibleFields({ before: null, after: { id: '1', name: 'Acme', email: null, city: '' } })).toEqual(['name'])
    expect(visibleFields({ before: { name: 'Acme', secret: 's' }, after: null })).toEqual(['name'])
  })

  it('names the record by name, email, CRM name or code', () => {
    expect(recordName({ before: null, after: { name: 'Acme', code: 'CUST-1' } })).toBe('Acme')
    expect(recordName({ before: { email: 'a@b.c' }, after: { status: 'DISABLED' } })).toBe('a@b.c')
    expect(recordName({ before: null, after: { image_file_id: 'x' } })).toBeNull()
  })
})
