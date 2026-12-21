import { describe, expect, it } from 'vitest';
import {
  customerCreateSchema,
  decodeCursor,
  encodeCursor,
  escapeLike,
  filterWhere,
  SORTS,
} from './customer.schemas.js';

const ID = '0b6f1c2e-8a7d-4c3b-9e1f-2a3b4c5d6e7f';

describe('customerCreateSchema', () => {
  it('needs only a name; blanks become null; emails are lower-cased', () => {
    expect(
      customerCreateSchema.parse({
        name: ' Acme ',
        email: ' A@B.COM ',
        city: '',
      }),
    ).toEqual({
      name: 'Acme',
      email: 'a@b.com',
      city: null,
    });
    expect(customerCreateSchema.safeParse({ name: ' ' }).success).toBe(false);
    expect(
      customerCreateSchema.safeParse({ name: 'x', email: 'nope' }).success,
    ).toBe(false);
    expect(
      customerCreateSchema.safeParse({ name: 'x', phone: 'call me' }).success,
    ).toBe(false);
  });

  it('country codes are ISO alpha-2, any case', () => {
    expect(
      customerCreateSchema.parse({ name: 'x', countryCode: 'in' }).countryCode,
    ).toBe('IN');
    expect(
      customerCreateSchema.safeParse({ name: 'x', countryCode: 'XX' }).success,
    ).toBe(false);
  });
});

describe('escapeLike', () => {
  it('escapes the LIKE wildcards and the escape character', () => {
    expect(escapeLike('50%_off\\')).toBe('50\\%\\_off\\\\');
  });
});

describe('filterWhere', () => {
  it('searches the lower-cased text, plus the digits of a phone-like query', () => {
    expect(filterWhere({ view: 'active', q: 'Acme' }).OR).toEqual([
      { searchText: { contains: 'acme' } },
    ]);
    expect(filterWhere({ view: 'active', q: '+91 98765' }).OR).toEqual([
      { searchText: { contains: '+91 98765' } },
      { searchText: { contains: '9198765' } },
    ]);
    expect(filterWhere({ view: 'active' }).OR).toBeUndefined();
  });
});

describe('cursors', () => {
  it('round-trip, and tampered ones are refused', () => {
    expect(decodeCursor(encodeCursor('acme', ID))).toEqual(['acme', ID]);
    expect(decodeCursor('not-a-cursor')).toBeNull();
    expect(decodeCursor(encodeCursor('acme', 'not-a-uuid'))).toBeNull();
  });

  it('each sort validates its own value', () => {
    expect(SORTS.newest.after('42', ID)).toEqual({ codeNumber: { lt: 42n } });
    expect(SORTS.newest.after('12; DROP', ID)).toBeNull();
    expect(SORTS.lastActivity.after('yesterday', ID)).toBeNull();
    // The leading inclusive bound is what lets the index range-scan (see SORTS).
    expect(SORTS.name.after('acme', ID)).toEqual({
      nameKey: { gte: 'acme' },
      OR: [{ nameKey: { gt: 'acme' } }, { id: { gt: ID } }],
    });
    const at = new Date('2026-12-21T10:00:00.000Z');
    expect(SORTS.lastActivity.after(at.toISOString(), ID)).toEqual({
      lastActivityAt: { lte: at },
      OR: [{ lastActivityAt: { lt: at } }, { id: { lt: ID } }],
    });
  });
});
