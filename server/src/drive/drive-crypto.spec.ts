import { describe, expect, it } from 'vitest';
import { seal, signState, unseal, verifyState } from './drive-crypto.js';

const KEY = 'k'.repeat(32);

describe('drive-crypto', () => {
  it('seal/unseal round-trips, with a fresh IV each time', () => {
    const a = seal(KEY, '1//refresh-token');
    expect(a).not.toContain('refresh');
    expect(seal(KEY, '1//refresh-token')).not.toBe(a);
    expect(unseal(KEY, a)).toBe('1//refresh-token');
  });

  it('unseal refuses a tampered value or another key', () => {
    const a = seal(KEY, 'secret');
    const parts = a.split('.');
    parts[3] = Buffer.from('other!').toString('base64url');
    expect(() => unseal(KEY, parts.join('.'))).toThrow();
    expect(() => unseal('x'.repeat(32), a)).toThrow();
    expect(() => unseal(KEY, 'garbage')).toThrow();
  });

  it('state: valid for the same user within 10 minutes only', () => {
    const now = 1_000_000;
    const s = signState(KEY, 'user-a', now);
    expect(verifyState(KEY, s, 'user-a', now + 60_000)).toBe(true);
    expect(verifyState(KEY, s, 'user-b', now)).toBe(false);
    expect(verifyState(KEY, s, 'user-a', now + 11 * 60_000)).toBe(false);
    expect(verifyState('x'.repeat(32), s, 'user-a', now)).toBe(false);
    const [exp, sig] = s.split('.');
    expect(verifyState(KEY, `${Number(exp) + 1}.${sig}`, 'user-a', now)).toBe(false);
    expect(verifyState(KEY, 'nonsense', 'user-a', now)).toBe(false);
  });
});
