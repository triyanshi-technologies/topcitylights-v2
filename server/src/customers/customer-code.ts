import { z } from 'zod';

const affix = z
  .string()
  .regex(/^[A-Za-z0-9\-_/.]{0,10}$/, 'Up to 10 letters, digits, - _ / or .');

export const customerCodeSchema = z.object({
  prefix: affix.optional(),
  suffix: affix.optional(),
  minDigits: z.number().int().min(1).max(10).optional(),
  nextNumber: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER).optional(),
});

export interface CodeFormat {
  prefix: string;
  suffix: string;
  minDigits: number;
}

/** The set_customer_code() trigger's rule: pad to minDigits, never cut. */
export const formatCode = (f: CodeFormat, n: number | bigint) =>
  f.prefix + String(n).padStart(f.minDigits, '0') + f.suffix;
