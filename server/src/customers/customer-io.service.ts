import { Injectable, StreamableFile } from '@nestjs/common';
import { Readable } from 'node:stream';
import { AuditService } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth-user.js';
import { AppError, ErrorCode } from '../common/errors.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { hasPermission } from '../rbac/permission.policy.js';
import { customerWhere, defaultTypeId } from './customer-access.js';
import {
  buildImport,
  csvLine,
  EXPORT_HEADER,
  parseCsv,
  type ImportRefs,
} from './customer-csv.js';
import type { CustomerFilter } from './customer.schemas.js';

const MAX_ROWS = 50_000;
const BATCH = 1_000;
const MAX_ERRORS = 500;

const exportSelect = {
  codeNumber: true,
  code: true,
  name: true,
  email: true,
  phone: true,
  fax: true,
  website: true,
  address: true,
  city: true,
  state: true,
  postalCode: true,
  countryCode: true,
  bankName: true,
  bankAccount: true,
  notes: true,
  createdAt: true,
  type: { select: { name: true } },
  source: { select: { name: true } },
  grade: { select: { name: true } },
  businessType: { select: { name: true } },
  contacts: {
    where: { isPrimary: true },
    select: { name: true, email: true, phone: true },
    take: 1,
  },
  owner: { select: { email: true } },
} satisfies Prisma.CustomerSelect;
type ExportRow = Prisma.CustomerGetPayload<{ select: typeof exportSelect }>;

/** In EXPORT_HEADER order. */
const exportLine = (c: ExportRow) =>
  csvLine([
    c.code,
    c.name,
    c.email,
    c.phone,
    c.fax,
    c.website,
    c.address,
    c.city,
    c.state,
    c.postalCode,
    c.countryCode,
    c.type?.name,
    c.source?.name,
    c.grade?.name,
    c.businessType?.name,
    c.bankName,
    c.bankAccount,
    c.notes,
    c.contacts[0]?.name,
    c.contacts[0]?.email,
    c.contacts[0]?.phone,
    c.owner?.email,
    c.createdAt.toISOString(),
  ]);

@Injectable()
export class CustomerIoService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** All or nothing: one transaction, batches of 1,000. A dry run validates and writes nothing. */
  async import(
    user: AuthUser,
    file: Express.Multer.File | undefined,
    dryRun: boolean,
  ) {
    if (!file)
      throw new AppError(
        400,
        ErrorCode.BAD_REQUEST,
        'Attach the CSV file as the "file" field',
      );
    let parsed: ReturnType<typeof parseCsv>;
    try {
      parsed = parseCsv(file.buffer);
    } catch (err) {
      throw new AppError(
        400,
        ErrorCode.IMPORT_INVALID,
        `Not a readable CSV file: ${(err as Error).message}`,
      );
    }
    const { headers, records } = parsed;
    if (!headers.includes('name') && !headers.includes('company'))
      throw new AppError(
        400,
        ErrorCode.IMPORT_INVALID,
        'The file needs a "name" column',
        [{ field: 'name', message: 'Missing column' }],
      );
    if (!records.length)
      throw new AppError(400, ErrorCode.IMPORT_INVALID, 'The file has no rows');
    if (records.length > MAX_ROWS)
      throw new AppError(
        400,
        ErrorCode.IMPORT_INVALID,
        `At most ${MAX_ROWS.toLocaleString('en')} rows per file`,
      );

    const { rows, errors } = buildImport(records, await this.refs(user));
    if (dryRun)
      return {
        rows: records.length,
        valid: rows.length,
        errors: errors.slice(0, MAX_ERRORS),
      };
    if (errors.length)
      throw new AppError(
        400,
        ErrorCode.IMPORT_INVALID,
        `${records.length - rows.length} rows have errors; nothing was imported`,
        errors.slice(0, MAX_ERRORS),
      );

    await this.prisma.tx(
      async (tx) => {
        for (let i = 0; i < rows.length; i += BATCH) {
          const batch = rows.slice(i, i + BATCH);
          // INSERT … RETURNING gives the rows back in file order, and the codes follow it.
          const created = await tx.customer.createManyAndReturn({
            data: batch.map((r) => ({ ...r.customer, createdById: user.id })),
            select: { id: true },
          });
          const contacts = batch.flatMap((r, j) =>
            r.contact
              ? [{ ...r.contact, customerId: created[j]!.id, isPrimary: true }]
              : [],
          );
          if (contacts.length)
            await tx.customerContact.createMany({ data: contacts });
          await tx.customerEvent.createMany({
            data: created.map((c) => ({
              customerId: c.id,
              actorId: user.id,
              kind: 'IMPORTED' as const,
              meta: { fileName: file.originalname },
            })),
          });
        }
      },
      { timeout: 300_000 },
    );
    await this.audit.log({
      action: 'customer.imported',
      entity: 'customers',
      meta: { rows: rows.length, fileName: file.originalname },
    });
    return { imported: rows.length };
  }

  /** The list's filters and data scope. Streamed: memory stays flat at any size. Logged with the row count. */
  async export(user: AuthUser, f: CustomerFilter) {
    const where = customerWhere(user, f);
    const rows = await this.prisma.base.customer.count({ where });
    await this.audit.log({
      action: 'customer.exported',
      entity: 'customers',
      meta: {
        filters: JSON.parse(JSON.stringify(f)) as Prisma.InputJsonObject,
        rows,
      },
    });
    const day = new Date().toISOString().slice(0, 10);
    return new StreamableFile(Readable.from(this.lines(where)), {
      type: 'text/csv; charset=utf-8',
      disposition: `attachment; filename="customers-${day}.csv"`,
    });
  }

  /** A BOM (Excel reads UTF-8 then), the header, then keyset batches of 1,000 on code_number. */
  private async *lines(where: Prisma.CustomerWhereInput) {
    yield `\uFEFF${csvLine(EXPORT_HEADER)}`;
    let after: bigint | null = null;
    for (;;) {
      const batch: ExportRow[] = await this.prisma.base.customer.findMany({
        where:
          after === null
            ? where
            : { AND: [where, { codeNumber: { lt: after } }] },
        orderBy: { codeNumber: 'desc' },
        take: BATCH,
        select: exportSelect,
      });
      if (batch.length) yield batch.map(exportLine).join('');
      if (batch.length < BATCH) return;
      after = batch.at(-1)!.codeNumber;
    }
  }

  /** Dropdown names, countries and users, loaded once per file. */
  private async refs(user: AuthUser): Promise<ImportRefs> {
    const [values, users, typeId] = await Promise.all([
      this.prisma.base.lookupValue.findMany({
        where: { isActive: true },
        select: { id: true, list: true, name: true, code: true },
      }),
      this.prisma.base.user.findMany({
        where: { status: 'ACTIVE' },
        select: { id: true, email: true },
      }),
      defaultTypeId(this.prisma),
    ]);
    const lookups: ImportRefs['lookups'] = {
      TYPE: new Map(),
      SOURCE: new Map(),
      GRADE: new Map(),
      BUSINESS_TYPE: new Map(),
    };
    const countries = new Map<string, string>();
    for (const v of values) {
      if (v.list !== 'COUNTRY') lookups[v.list].set(v.name.toLowerCase(), v.id);
      else if (v.code)
        countries
          .set(v.code.toLowerCase(), v.code)
          .set(v.name.toLowerCase(), v.code);
    }
    return {
      lookups,
      countries,
      users: new Map(users.map((u) => [u.email, u.id])),
      importerId: user.id,
      canAssign: hasPermission(user, 'customer.transfer_pool'),
      defaultTypeId: typeId,
    };
  }
}
