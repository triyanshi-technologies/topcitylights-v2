import { expect, it } from 'vitest';
import { pageNumber, skipRows } from './paging.js';

it('skips the pages before, and nothing without a page number', () => {
  expect(skipRows({ page: 1, limit: 25 })).toBe(0);
  expect(skipRows({ page: 3, limit: 25 })).toBe(50);
  expect(skipRows({ limit: 25 })).toBeUndefined();
});

it('reads ?page= as a whole number from 1', () => {
  expect(pageNumber.parse('2')).toBe(2);
  expect(pageNumber.parse(undefined)).toBeUndefined();
  for (const bad of ['0', '-1', '1.5', 'x']) expect(pageNumber.safeParse(bad).success).toBe(false);
});
