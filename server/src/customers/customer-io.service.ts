import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth-user.js';
import { AppError, ErrorCode } from '../common/errors.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { hasPermission } from '../rbac/permission.policy.js';
import { defaultTypeId } from './customer-access.js';
import { buildImport, parseCsv, type ImportRefs } from './customer-csv.js';

const MAX_ROWS = 50_000;
const BATCH = 1_000;
const MAX_ERRORS = 500;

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
