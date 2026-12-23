import { z } from 'zod';
import { pageNumber, sortDir } from '../common/paging.js';
import type { Prisma } from '../generated/prisma/client.js';
import { ISO_COUNTRY_CODES } from '../settings/lookup-lists.js';

export const idParam = z.uuid();

/** Optional free text: trimmed; '' clears it (null). */
export const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((s) => s || null)
    .nullable()
    .optional();

/** The profile's phone rule. */
export const phone = z
  .string()
  .trim()
  .regex(/^(\+?[\d\s()-]{3,30})?$/, 'Use digits, spaces, +, - and ()')
  .transform((s) => s || null)
  .nullable()
  .optional();

/** Lower-cased; '' clears it. */
export const email = z
  .string()
  .trim()
  .max(254)
  .transform((s) => s.toLowerCase() || null)
  .pipe(z.email().nullable())
  .nullable()
  .optional();

const lookupId = z.uuid().nullable().optional();
const country = z
  .string()
  .trim()
  .transform((s) => s.toUpperCase() || null)
  .refine(
    (c) => c === null || ISO_COUNTRY_CODES.includes(c),
    'Unknown country code',
  )
  .nullable()
  .optional();

/** Every editable field of a customer, in timeline order. Only the name is required. */
export const customerFields = {
  name: z.string().trim().min(1, 'Required').max(200),
  typeId: lookupId,
  sourceId: lookupId,
  gradeId: lookupId,
  businessTypeId: lookupId,
  countryCode: country,
  email,
  phone,
  fax: phone,
  website: text(255),
  address: text(500),
  city: text(100),
  state: text(100),
  postalCode: text(20),
  bankName: text(100),
  bankAccount: text(50),
  notes: text(5000),
};
export type CustomerField = keyof typeof customerFields;

export const customerCreateSchema = z.object({
  ...customerFields,
  ownerId: z.uuid().optional(),
});
export const customerUpdateSchema = z.object(customerFields).partial();
export type CustomerCreate = z.infer<typeof customerCreateSchema>;
export type CustomerUpdate = z.infer<typeof customerUpdateSchema>;

const optionalId = z.uuid().optional();
export const customerFilterSchema = z.object({
  /** 3+ characters: the shortest string a trigram index can use. */
  q: z.string().trim().min(3).max(100).optional(),
  typeId: optionalId,
  sourceId: optionalId,
  gradeId: optionalId,
  businessTypeId: optionalId,
  countryCode: z.string().trim().toUpperCase().length(2).optional(),
  ownerId: optionalId,
  /** Customers that have this product (customer_products). */
  productId: optionalId,
  createdFrom: z.coerce.date().optional(),
  createdTo: z.coerce.date().optional(),
});
export const customerListSchema = customerFilterSchema.extend({
  /** All but the first three only work with `page`, as does `dir`. */
  sort: z
    .enum([
      'newest',
      'name',
      'lastActivity',
      'type',
      'grade',
      'location',
      'owner',
      'createdAt',
    ])
    .default('newest'),
  dir: sortDir,
  cursor: z.string().max(500).optional(),
  page: pageNumber,
  limit: z.coerce.number().int().min(1).max(100).default(25),
});
export type CustomerFilter = z.infer<typeof customerFilterSchema>;
export type CustomerListQuery = z.infer<typeof customerListSchema>;

/** Prisma's `contains` hands % and _ to LIKE as wildcards: escape them, and the escape character. */
export const escapeLike = (s: string) => s.replace(/[\\%_]/g, '\\$&');

/** Filters and search. The data scope comes from customer-access.ts. */
export function filterWhere(f: CustomerFilter): Prisma.CustomerWhereInput {
  const where: Prisma.CustomerWhereInput = {
    typeId: f.typeId,
    sourceId: f.sourceId,
    gradeId: f.gradeId,
    businessTypeId: f.businessTypeId,
    countryCode: f.countryCode,
    ownerId: f.ownerId,
    createdAt: { gte: f.createdFrom, lte: f.createdTo },
    ...(f.productId && { products: { some: { productId: f.productId } } }),
  };
  if (f.q) {
    const q = f.q.toLowerCase();
    const digits = q.replace(/\D/g, '');
    // "98765 43210" also finds "+91-98765-43210" through the digits-only copy in search_text.
    const phoneLike =
      /^[\d\s()+.-]+$/.test(q) && digits.length >= 3 && digits !== q;
    where.OR = [
      { searchText: { contains: escapeLike(q) } },
      ...(phoneLike ? [{ searchText: { contains: digits } }] : []),
    ];
  }
  return where;
}

interface CursorRow {
  id: string;
  codeNumber: bigint;
  nameKey: string | null;
  lastActivityAt: Date;
}
interface Sort {
  value(row: CursorRow): string;
  /** The rows after the cursor; null when the value is not one this sort produces. */
  after(value: string, id: string): Prisma.CustomerWhereInput | null;
}

/**
 * Each sort has its own index (migration), so every page is an index range scan.
 * Two-column cursors lead with the inclusive bound (gte/lte): Postgres can't range-scan
 * `a > x OR (a = x AND id > y)` alone, and filtered every earlier row (130k at 200k customers).
 */
export const SORTS: Record<'newest' | 'name' | 'lastActivity', Sort> = {
  newest: {
    value: (r) => r.codeNumber.toString(),
    after: (v) =>
      /^\d{1,19}$/.test(v) ? { codeNumber: { lt: BigInt(v) } } : null,
  },
  name: {
    value: (r) => r.nameKey ?? '',
    after: (v, id) => ({
      nameKey: { gte: v },
      OR: [{ nameKey: { gt: v } }, { id: { gt: id } }],
    }),
  },
  lastActivity: {
    value: (r) => r.lastActivityAt.toISOString(),
    after: (v, id) => {
      const at = new Date(v);
      return Number.isNaN(at.getTime())
        ? null
        : {
            lastActivityAt: { lte: at },
            OR: [{ lastActivityAt: { lt: at } }, { id: { lt: id } }],
          };
    },
  },
};

/** The sort to page through by cursor; undefined when this order only has page numbers. */
export const cursorSort = (
  q: Pick<CustomerListQuery, 'sort' | 'dir'>,
): Sort | undefined =>
  q.dir ? undefined : (SORTS as Partial<Record<string, Sort>>)[q.sort];

/** The list's order. Type and grade follow the admin's order in Settings, not the alphabet. */
export function customerOrder({
  sort,
  dir,
}: Pick<
  CustomerListQuery,
  'sort' | 'dir'
>): Prisma.CustomerOrderByWithRelationInput[] {
  const d = dir ?? 'asc';
  const newestFirst = dir ?? 'desc';
  // ponytail: type, grade, location, owner and createdAt sort without an index; add one if lists get slow.
  switch (sort) {
    case 'newest':
      return [{ codeNumber: newestFirst }];
    case 'lastActivity':
      return [{ lastActivityAt: newestFirst }, { id: newestFirst }];
    case 'createdAt':
      return [{ createdAt: newestFirst }, { id: newestFirst }];
    case 'name':
      return [{ nameKey: d }, { id: d }];
    case 'type':
      return [{ type: { sortOrder: d } }, { nameKey: 'asc' }, { id: 'asc' }];
    case 'grade':
      return [{ grade: { sortOrder: d } }, { nameKey: 'asc' }, { id: 'asc' }];
    case 'location':
      return [
        { countryCode: { sort: d, nulls: 'last' } },
        { city: { sort: d, nulls: 'last' } },
        { id: 'asc' },
      ];
    case 'owner':
      return [{ owner: { name: d } }, { nameKey: 'asc' }, { id: 'asc' }];
  }
}

/** Opaque to clients: base64url of [sort value, id]. */
export const encodeCursor = (value: string, id: string) =>
  Buffer.from(JSON.stringify([value, id])).toString('base64url');

export function decodeCursor(cursor: string): [string, string] | null {
  try {
    const v: unknown = JSON.parse(Buffer.from(cursor, 'base64url').toString());
    return Array.isArray(v) &&
      v.length === 2 &&
      typeof v[0] === 'string' &&
      idParam.safeParse(v[1]).success
      ? [v[0], v[1] as string]
      : null;
  } catch {
    return null;
  }
}
