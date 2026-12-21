import { parse } from 'csv-parse/sync';
import { z } from 'zod';
import type { Prisma } from '../generated/prisma/client.js';
import type { LookupList } from '../generated/prisma/enums.js';
import { customerFields, email, phone } from './customer.schemas.js';

type ListName = Exclude<LookupList, 'COUNTRY'>;

/** "Contact Person-Email " → "contact_person_email". */
export const normalizeHeader = (h: string) =>
  h
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');

/** Headers (normalized) and records. The whole file: uploads are capped at 10 MB. */
export function parseCsv(input: Buffer): {
  headers: string[];
  records: Record<string, string>[];
} {
  let headers: string[] = [];
  const records = parse(input, {
    bom: true,
    columns: (h: string[]) => (headers = h.map(normalizeHeader)),
    skip_empty_lines: true,
    trim: true,
    relax_column_count: true,
  }) as Record<string, string>[];
  return { headers, records };
}

/** Canonical column → aliases (normalized). The first non-empty one wins, so `name` beats `company`. */
const COLUMNS = {
  name: ['company'],
  email: [],
  phone: [],
  fax: [],
  website: [],
  address: [],
  city: [],
  state: ['province'],
  postal_code: [],
  bank_name: [],
  bank_account: [],
  notes: [],
  country: [],
  type: ['status'],
  source: [],
  grade: [],
  business_type: [],
  contact_name: ['contact_person_name'],
  contact_email: ['contact_person_email'],
  contact_phone: ['contact_person_phone'],
  owner_email: [],
} satisfies Record<string, string[]>;
type Column = keyof typeof COLUMNS;

const TEXT = [
  'name',
  'email',
  'phone',
  'fax',
  'website',
  'address',
  'city',
  'state',
  'postal_code',
  'bank_name',
  'bank_account',
  'notes',
] as const;
const LISTS = {
  type: 'TYPE',
  source: 'SOURCE',
  grade: 'GRADE',
  business_type: 'BUSINESS_TYPE',
} as const satisfies Partial<Record<Column, ListName>>;

const camel = (s: string) =>
  s.replace(/_(\w)/g, (_, c: string) => c.toUpperCase());
const snake = (s: string) => s.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);

const rowSchema = z.object(customerFields).pick({
  name: true,
  email: true,
  phone: true,
  fax: true,
  website: true,
  address: true,
  city: true,
  state: true,
  postalCode: true,
  bankName: true,
  bankAccount: true,
  notes: true,
});
const contactSchema = z.object({ name: z.string().max(200), email, phone });

export interface ImportRefs {
  /** Active values per list: lower-cased name → id. */
  lookups: Record<ListName, Map<string, string>>;
  /** Lower-cased ISO code and English name → ISO code. */
  countries: Map<string, string>;
  /** ACTIVE users: email → id. */
  users: Map<string, string>;
  importerId: string;
  /** customer.transfer_pool: owner_email may name someone else. */
  canAssign: boolean;
  defaultTypeId: string | null;
}
export interface ImportRow {
  customer: Omit<Prisma.CustomerCreateManyInput, 'createdById'>;
  contact: z.infer<typeof contactSchema> | null;
}
export interface ImportError {
  /** The spreadsheet row: the header is row 1. */
  row: number;
  /** The canonical CSV column. */
  field: string;
  message: string;
}

/** Undoes the export's CSV-injection guard: a ' in front of = + - @ tab or CR. */
const unguard = (s: string) => (/^'[=+\-@\t\r]/.test(s) ? s.slice(1) : s);

/** Validates every record and maps names to ids. Pure: the caller loads `refs` once. */
export function buildImport(
  records: Record<string, string | undefined>[],
  refs: ImportRefs,
) {
  const rows: ImportRow[] = [];
  const errors: ImportError[] = [];
  records.forEach((record, i) => {
    const row = i + 2;
    const failedBefore = errors.length;
    const fail = (field: string, message: string) =>
      errors.push({ row, field, message });
    const cell = (col: Column) => {
      for (const h of [col, ...COLUMNS[col]]) {
        const v = record[h]?.trim();
        if (v) return unguard(v);
      }
      return '';
    };

    const fields = rowSchema.safeParse(
      Object.fromEntries(TEXT.map((c) => [camel(c), cell(c)])),
    );
    if (!fields.success)
      for (const issue of fields.error.issues)
        fail(snake(String(issue.path[0])), issue.message);

    const ids: Partial<Record<keyof typeof LISTS, string>> = {};
    for (const [col, list] of Object.entries(LISTS) as [
      keyof typeof LISTS,
      ListName,
    ][]) {
      const v = cell(col);
      if (!v) continue;
      const id = refs.lookups[list].get(v.toLowerCase());
      if (id) ids[col] = id;
      else fail(col, `"${v}" is not an active value of the ${list} list`);
    }

    const countryCell = cell('country');
    const countryCode = countryCell
      ? (refs.countries.get(countryCell.toLowerCase()) ?? null)
      : null;
    if (countryCell && !countryCode)
      fail('country', `Unknown country "${countryCell}"`);

    let ownerId = refs.importerId;
    const ownerEmail = cell('owner_email').toLowerCase();
    if (ownerEmail) {
      const id = refs.users.get(ownerEmail);
      if (!id) fail('owner_email', 'Not an active user');
      else if (id !== refs.importerId && !refs.canAssign)
        fail(
          'owner_email',
          'Choosing another owner needs customer.transfer_pool',
        );
      else ownerId = id;
    }

    const c = {
      name: cell('contact_name'),
      email: cell('contact_email'),
      phone: cell('contact_phone'),
    };
    const contact = contactSchema.safeParse(c);
    if (!contact.success)
      for (const issue of contact.error.issues)
        fail(`contact_${String(issue.path[0])}`, issue.message);
    if (!c.name && (c.email || c.phone))
      fail('contact_name', 'Required when a contact email or phone is set');

    if (errors.length > failedBefore || !fields.success || !contact.success)
      return;
    rows.push({
      customer: {
        ...fields.data,
        typeId: ids.type ?? refs.defaultTypeId,
        sourceId: ids.source ?? null,
        gradeId: ids.grade ?? null,
        businessTypeId: ids.business_type ?? null,
        countryCode,
        ownerId,
      },
      contact: c.name ? contact.data : null,
    });
  });
  return { rows, errors };
}

/** The import columns, plus code, owner_email and created_at; a re-import ignores the extras. */
export const EXPORT_HEADER = [
  'code',
  'name',
  'email',
  'phone',
  'fax',
  'website',
  'address',
  'city',
  'state',
  'postal_code',
  'country',
  'type',
  'source',
  'grade',
  'business_type',
  'bank_name',
  'bank_account',
  'notes',
  'contact_name',
  'contact_email',
  'contact_phone',
  'owner_email',
  'created_at',
] as const;

/** One cell: text a spreadsheet would run as a formula gets a leading ' (CSV injection), then RFC 4180 quoting. */
export function csvCell(v: string | null | undefined): string {
  let s = v ?? '';
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export const csvLine = (cells: readonly (string | null | undefined)[]) =>
  `${cells.map(csvCell).join(',')}\r\n`;
