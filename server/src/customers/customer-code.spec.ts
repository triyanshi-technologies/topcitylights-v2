import { describe, expect, it } from 'vitest';
import { customerCodeSchema, formatCode } from './customer-code.js';

describe('formatCode', () => {
  it('pads to minDigits and grows past it, like the database trigger', () => {
    expect(formatCode({ prefix: 'CUST-', suffix: '', minDigits: 4 }, 1)).toBe(
      'CUST-0001',
    );
    expect(formatCode({ prefix: 'TY', suffix: '', minDigits: 4 }, 10000n)).toBe(
      'TY10000',
    );
    expect(formatCode({ prefix: '', suffix: '/IN', minDigits: 1 }, 7)).toBe(
      '7/IN',
    );
  });
});

describe('customerCodeSchema', () => {
  it('prefix and suffix: up to 10 letters, digits, - _ / .', () => {
    for (const ok of ['', 'CUST-', 'A/B.C_D'])
      expect(customerCodeSchema.safeParse({ prefix: ok }).success).toBe(true);
    for (const bad of ['TOO-LONG-PREFIX', 'a b', '<x>'])
      expect(customerCodeSchema.safeParse({ prefix: bad }).success).toBe(false);
  });

  it('minDigits 1-10, nextNumber from 1', () => {
    expect(customerCodeSchema.safeParse({ minDigits: 0 }).success).toBe(false);
    expect(customerCodeSchema.safeParse({ minDigits: 11 }).success).toBe(false);
    expect(customerCodeSchema.safeParse({ nextNumber: 0 }).success).toBe(false);
    expect(
      customerCodeSchema.safeParse({ minDigits: 6, nextNumber: 1335 }).success,
    ).toBe(true);
  });
});
