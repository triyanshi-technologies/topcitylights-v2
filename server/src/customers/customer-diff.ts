import { customerFields, type CustomerField } from './customer.schemas.js';

export interface Change {
  field: CustomerField;
  from: unknown;
  to: unknown;
}

const FIELDS = Object.keys(customerFields) as CustomerField[];

/** Bank accounts on the timeline: the last 4 characters only. The admin event log keeps full values. */
export const maskAccount = (v: unknown) =>
  typeof v === 'string' && v
    ? v.length > 4
      ? `••••${v.slice(-4)}`
      : '••••'
    : null;

/** The fields `next` sets to a different value, for the UPDATED timeline entry. */
export function diff(
  prev: Record<string, unknown>,
  next: Record<string, unknown>,
): Change[] {
  return FIELDS.filter(
    (f) => next[f] !== undefined && (next[f] ?? null) !== (prev[f] ?? null),
  ).map((f) =>
    f === 'bankAccount'
      ? { field: f, from: maskAccount(prev[f]), to: maskAccount(next[f]) }
      : { field: f, from: prev[f] ?? null, to: next[f] ?? null },
  );
}
