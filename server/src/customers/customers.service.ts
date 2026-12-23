import { Injectable } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { Page } from '../common/api-response.js';
import { AppError, ErrorCode } from '../common/errors.js';
import { skipRows } from '../common/paging.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { hasPermission } from '../rbac/permission.policy.js';
import {
  customerNotFound,
  customerWhere,
  defaultTypeId,
  findVisible,
  requireActiveUser,
  visibleWhere,
} from './customer-access.js';
import { diff } from './customer-diff.js';
import {
  decodeCursor,
  encodeCursor,
  cursorSort,
  customerOrder,
  type CustomerCreate,
  type CustomerFilter,
  type CustomerListQuery,
  type CustomerUpdate,
} from './customer.schemas.js';

const NAME = { select: { id: true, name: true } } as const;
/** Internal columns: never in a response (code_number is a BigInt, which JSON can't carry). */
const OMIT = {
  codeNumber: true,
  nameKey: true,
  searchText: true,
  contactsText: true,
} as const;
const LOOKUPS = {
  typeId: 'TYPE',
  sourceId: 'SOURCE',
  gradeId: 'GRADE',
  businessTypeId: 'BUSINESS_TYPE',
} as const;

const listSelect = {
  id: true,
  code: true,
  name: true,
  countryCode: true,
  city: true,
  lastActivityAt: true,
  createdAt: true,
  codeNumber: true,
  nameKey: true,
  type: NAME,
  grade: NAME,
  owner: NAME,
  contacts: { where: { isPrimary: true }, select: { name: true }, take: 1 },
} satisfies Prisma.CustomerSelect;
type ListRow = Prisma.CustomerGetPayload<{
  select: typeof listSelect;
}>;

/** The list row (spec §4.1). */
const toRow = (r: ListRow) => ({
  id: r.id,
  code: r.code,
  name: r.name,
  type: r.type,
  grade: r.grade,
  countryCode: r.countryCode,
  city: r.city,
  owner: r.owner,
  primaryContact: r.contacts[0] ?? null,
  lastActivityAt: r.lastActivityAt,
  createdAt: r.createdAt,
});

@Injectable()
export class CustomersService {
  constructor(private readonly prisma: PrismaService) {}

  /** By cursor (keyset: no OFFSET, no total) or by page number. */
  async list(user: AuthUser, q: CustomerListQuery) {
    const sort = cursorSort(q);
    const where = [customerWhere(user, q)];
    if (q.cursor) {
      const c = decodeCursor(q.cursor);
      const after = c && sort?.after(...c);
      if (!after)
        throw new AppError(400, ErrorCode.BAD_REQUEST, 'Invalid cursor');
      where.push(after);
    }
    const [rows, total] = await Promise.all([
      this.prisma.base.customer.findMany({
        where: { AND: where },
        orderBy: customerOrder(q),
        skip: skipRows(q),
        take: q.limit + 1,
        select: listSelect,
      }),
      q.page ? this.prisma.base.customer.count({ where: { AND: where } }) : undefined,
    ]);
    const page = rows.slice(0, q.limit);
    const last = page.at(-1);
    return new Page(
      page.map(toRow),
      sort && rows.length > q.limit && last
        ? encodeCursor(sort.value(last), last.id)
        : null,
      total,
    );
  }

  async count(user: AuthUser, f: CustomerFilter) {
    return {
      count: await this.prisma.base.customer.count({
        where: customerWhere(user, f),
      }),
    };
  }

  get(user: AuthUser, id: string) {
    return this.detail({ AND: [{ id }, visibleWhere(user)] });
  }

  /** Owner = creator, unless `ownerId` names another active user, which needs customer.transfer. */
  async create(user: AuthUser, input: CustomerCreate) {
    const { ownerId = user.id, ...fields } = input;
    if (ownerId !== user.id) {
      if (!hasPermission(user, 'customer.transfer'))
        throw new AppError(
          403,
          ErrorCode.FORBIDDEN,
          'Choosing another owner needs customer.transfer',
        );
      await requireActiveUser(this.prisma, ownerId);
    }
    await this.checkLookups(fields);
    const typeId =
      fields.typeId !== undefined
        ? fields.typeId
        : await defaultTypeId(this.prisma);
    const { id } = await this.prisma.tx(async (tx) => {
      const c = await tx.customer.create({
        data: { ...fields, typeId, ownerId, createdById: user.id },
        select: { id: true },
      });
      await tx.customerEvent.create({
        data: { customerId: c.id, actorId: user.id, kind: 'CREATED' },
      });
      return c;
    });
    // Not through get(): the creator may have handed it to someone outside their own scope.
    return this.detail({ id });
  }

  async update(user: AuthUser, id: string, input: CustomerUpdate) {
    await findVisible(this.prisma, user, id);
    const prev = await this.prisma.base.customer.findUniqueOrThrow({
      where: { id },
      omit: OMIT,
    });
    const changes = diff(prev, input);
    if (changes.length) {
      const data = Object.fromEntries(
        changes.map((c) => [c.field, input[c.field]]),
      );
      await this.checkLookups(data);
      await this.prisma.tx(async (tx) => {
        // Guarded: a transfer out of the user's scope, or a delete, since findVisible() wins.
        const { count } = await tx.customer.updateMany({
          where: { AND: [{ id }, visibleWhere(user)] },
          data: data as Prisma.CustomerUncheckedUpdateManyInput,
        });
        if (!count) throw customerNotFound();
        await tx.customerEvent.create({
          data: {
            customerId: id,
            actorId: user.id,
            kind: 'UPDATED',
            meta: { changes } as unknown as Prisma.InputJsonObject,
          },
        });
      });
    }
    return this.detail({ id });
  }

  /** The full record: contacts primary first, dropdown and user names. */
  private async detail(where: Prisma.CustomerWhereInput) {
    const c = await this.prisma.base.customer.findFirst({
      where,
      omit: OMIT,
      include: {
        type: NAME,
        source: NAME,
        grade: NAME,
        businessType: NAME,
        owner: NAME,
        createdBy: NAME,
        contacts: {
          orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
          omit: { customerId: true },
        },
      },
    });
    if (!c) throw customerNotFound();
    return c;
  }

  /** Each dropdown id must be an active value of its own list: 400 INVALID_REFERENCE. */
  private async checkLookups(fields: Record<string, unknown>) {
    const wanted = (Object.keys(LOOKUPS) as (keyof typeof LOOKUPS)[]).flatMap(
      (field) => {
        const id = fields[field];
        return typeof id === 'string'
          ? [{ field, id, list: LOOKUPS[field] }]
          : [];
      },
    );
    if (!wanted.length) return;
    const found = await this.prisma.base.lookupValue.findMany({
      where: { id: { in: wanted.map((w) => w.id) }, isActive: true },
      select: { id: true, list: true },
    });
    const bad = wanted.filter(
      (w) => !found.some((v) => v.id === w.id && v.list === w.list),
    );
    if (bad.length)
      throw new AppError(
        400,
        ErrorCode.INVALID_REFERENCE,
        'Some dropdown values are not valid',
        bad.map((b) => ({
          field: b.field,
          message: `Not an active value of the ${b.list} list`,
        })),
      );
  }
}
