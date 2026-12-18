import { describe, expect, it } from 'vitest';
import { toLoginRecord } from './login-history.listener.js';

describe('toLoginRecord', () => {
  it('maps sign-in, 2FA results, and ignores the rest', () => {
    expect(
      toLoginRecord({
        type: 'sign-in',
        userId: 'u',
        method: 'password',
        mfa: 'pending',
      } as any),
    ).toEqual({
      userId: 'u',
      success: true,
      method: 'password',
      mfaPending: true,
    });
    expect(toLoginRecord({ type: 'sign-in', userId: 'u' } as any)).toEqual({
      userId: 'u',
      success: true,
      method: 'unknown',
      mfaPending: false,
    });
    expect(
      toLoginRecord({
        type: 'mfa-verified',
        userId: 'u',
        method: 'totp',
      } as any),
    ).toEqual({ userId: 'u', success: true, method: 'totp' });
    expect(
      toLoginRecord({
        type: 'mfa-failed',
        userId: 'u',
        method: 'totp',
        failures: 5,
        locked: true,
      } as any),
    ).toEqual({
      userId: 'u',
      success: false,
      method: 'totp',
      failureReason: 'mfa_locked',
    });
    expect(
      toLoginRecord({
        type: 'mfa-failed',
        userId: 'u',
        method: 'recovery-code',
        failures: 1,
        locked: false,
      } as any)?.failureReason,
    ).toBe('mfa_failed');
    expect(toLoginRecord({ type: 'sign-out', userId: 'u' } as any)).toBeNull();
  });
});
