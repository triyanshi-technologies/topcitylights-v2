import { describe, expect, it } from 'vitest';
import {
  countryName,
  ISO_COUNTRY_CODES,
  listFromSlug,
  lookupSeedRows,
} from './lookup-lists.js';

describe('lookup lists', () => {
  it('maps URL slugs to lists and rejects anything else', () => {
    expect(listFromSlug('business-type')).toBe('BUSINESS_TYPE');
    expect(listFromSlug('country')).toBe('COUNTRY');
    expect(listFromSlug('BUSINESS_TYPE')).toBeUndefined();
    expect(listFromSlug('toString')).toBeUndefined();
  });

  it('has the 249 ISO 3166-1 countries with English names', () => {
    expect(ISO_COUNTRY_CODES).toHaveLength(249);
    expect(new Set(ISO_COUNTRY_CODES).size).toBe(249);
    expect(countryName('IN')).toBe('India');
    expect(countryName('AE')).toBe('United Arab Emirates');
  });

  it('seed rows cover every list, countries with codes', () => {
    const rows = lookupSeedRows();
    expect(new Set(rows.map((r) => r.list))).toEqual(
      new Set(['TYPE', 'SOURCE', 'GRADE', 'BUSINESS_TYPE', 'COUNTRY']),
    );
    expect(
      rows.filter((r) => r.list === 'COUNTRY').every((r) => r.code && r.name),
    ).toBe(true);
  });
});
