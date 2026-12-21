import { describe, expect, it } from 'vitest';
import { diff, maskAccount } from './customer-diff.js';

describe('diff', () => {
  it('lists changed fields only, in field order, with bank accounts masked', () => {
    const prev = {
      name: 'Acme',
      city: 'Surat',
      bankAccount: '001122334455',
      email: null,
    };
    expect(
      diff(prev, {
        name: 'Acme',
        city: 'Pune',
        bankAccount: '998877665544',
        email: undefined,
      }),
    ).toEqual([
      { field: 'city', from: 'Surat', to: 'Pune' },
      { field: 'bankAccount', from: '••••4455', to: '••••5544' },
    ]);
  });

  it('clearing a field is a change to null', () => {
    expect(diff({ city: 'Surat' }, { city: null })).toEqual([
      { field: 'city', from: 'Surat', to: null },
    ]);
  });
});

describe('maskAccount', () => {
  it('shows the last 4 characters of longer values only', () => {
    expect(maskAccount('123')).toBe('••••');
    expect(maskAccount(null)).toBeNull();
  });
});
