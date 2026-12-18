import { describe, expect, it } from 'vitest';
import { companySettingsSchema } from './company-settings.service.js';

const fields = (input: object) => {
  const r = companySettingsSchema.safeParse(input);
  return r.success ? [] : r.error.issues.map((i) => i.path.join('.')).sort();
};

describe('companySettingsSchema', () => {
  it('accepts valid values; normalizes the country code; empty text becomes null', () => {
    const r = companySettingsSchema.parse({
      timezone: 'Asia/Kolkata',
      countryCode: 'in',
      website: 'http://topcity.test',
      city: '',
    });
    expect(r).toEqual({
      timezone: 'Asia/Kolkata',
      countryCode: 'IN',
      website: 'http://topcity.test',
      city: null,
    });
  });

  it('rejects bad timezone, country, email, website and non-https logo', () => {
    expect(
      fields({
        timezone: 'Mars/Base',
        countryCode: 'XX',
        email: 'nope',
        website: 'ftp://x.test',
        logoUrl: 'http://x.test/l.png',
      }),
    ).toEqual(['countryCode', 'email', 'logoUrl', 'timezone', 'website']);
  });

  it('rejects an empty CRM name', () => {
    expect(fields({ crmName: '  ' })).toEqual(['crmName']);
  });
});
