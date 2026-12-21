import { Injectable } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { Page } from '../common/api-response.js';
import { AppError, ErrorCode } from '../common/errors.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { hasPermission } from '../rbac/permission.policy.js';
import {
  customerNotFound,
  customerWhere,
  defaultTypeId,
  findEditable,
  findVisible,
  inScope,
  invalidStatus,
  requireActiveUser,
  visibleWhere,
} from './customer-access.js';
import { diff } from './customer-diff.js';
import {
  decodeCursor,
  encodeCursor,
  SORTS,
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

const listSelect = (userId: string) =>
  ({
    id: true,
    code: true,
    name: true,
    countryCode: true,
    city: true,
    status: true,
    lastActivityAt: true,
    createdAt: true,
    codeNumber: true,
    nameKey: true,
    type: NAME,
    grade: NAME,
    owner: NAME,
    contacts: { where: { isPrimary: true }, select: { name: true }, take: 1 },
    stars: { where: { userId }, select: { userId: true } },
  }) satisfies Prisma.CustomerSelect;
type ListRow = Prisma.CustomerGetPayload<{
  select: ReturnType<typeof listSelect>;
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
  starred: r.stars.length > 0,
  status: r.status,
  lastActivityAt: r.lastActivityAt,
  createdAt: r.createdAt,
});

@Injectable()
export class CustomersService {
  constructor(private readonly prisma: PrismaService) {}

  /** Keyset paging: no OFFSET, no total. */
  async list(user: AuthUser, q: CustomerListQuery) {
    const sort = SORTS[q.sort];
    const where = [customerWhere(user, q)];
    if (q.cursor) {
      const c = decodeCursor(q.cursor);
      const after = c && sort.after(...c);
      if (!after)
        throw new AppError(400, ErrorCode.BAD_REQUEST, 'Invalid cursor');
      where.push(after);
    }
    const rows = await this.prisma.base.customer.findMany({
      where: { AND: where },
      orderBy: sort.orderBy,
      take: q.limit + 1,
      select: listSelect(user.id),
    });
    const page = rows.slice(0, q.limit);
    const last = page.at(-1);
    return new Page(
      page.map(toRow),
      rows.length > q.limit && last
        ? encodeCursor(sort.value(last), last.id)
        : null,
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
    return this.detail(user.id, { AND: [{ id }, visibleWhere(user)] });
  }

  /** Owner = creator, unless `ownerId` names another active user, which needs customer.transfer_pool. */
  async create(user: AuthUser, input: CustomerCreate) {
    const { ownerId = user.id, ...fields } = input;
    if (ownerId !== user.id) {
      if (!hasPermission(user, 'customer.transfer_pool'))
        throw new AppError(
          403,
          ErrorCode.FORBIDDEN,
          'Choosing another owner needs customer.transfer_pool',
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
    return this.detail(user.id, { id });
  }

  async update(user: AuthUser, id: string, input: CustomerUpdate) {
    await findEditable(this.prisma, user, id);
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
        // Guarded: a release, transfer or recycle since findEditable() wins.
        const { count } = await tx.customer.updateMany({
          where: { AND: [{ id, status: 'ACTIVE' }, inScope(user)] },
          data: data as Prisma.CustomerUncheckedUpdateManyInput,
        });
        if (!count)
          throw invalidStatus('The customer changed meanwhile; reload it');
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
    return this.detail(user.id, { id });
  }

  /** Personal favourites, idempotent. Not audited: the plain client. */
  async star(user: AuthUser, id: string, starred: boolean) {
    await findVisible(this.prisma, user, id);
    if (starred)
      await this.prisma.base.customerStar.createMany({
        data: [{ userId: user.id, customerId: id }],
        skipDuplicates: true,
      });
    else
      await this.prisma.base.customerStar.deleteMany({
        where: { userId: user.id, customerId: id },
      });
    return { starred };
  }

  /** The full record: contacts primary first, dropdown and user names, the caller's star. */
  private async detail(userId: string, where: Prisma.CustomerWhereInput) {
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
        stars: { where: { userId }, select: { userId: true } },
      },
    });
    if (!c) throw customerNotFound();
    const { stars, ...customer } = c;
    return { ...customer, starred: stars.length > 0 };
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
