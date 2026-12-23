import { Injectable } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { Page } from '../common/api-response.js';
import { AppError, ErrorCode } from '../common/errors.js';
import { skipRows } from '../common/paging.js';
import { findVisible } from '../customers/customer-access.js';
import { decodeCursor, encodeCursor } from '../customers/customer.schemas.js';
import { PrismaService, type Tx } from '../prisma/prisma.service.js';
import {
  productSelect,
  productView,
  type CustomerProductInput,
  type CustomerProductsAdd,
  type CustomerProductsQuery,
} from './product.schemas.js';
import { productNotFound } from './products.service.js';

const select = {
  productId: true,
  note: true,
  createdAt: true,
  updatedAt: true,
  createdBy: { select: { id: true, name: true } },
  product: { select: productSelect },
} as const;
type Row = { product: Parameters<typeof productView>[0] } & Record<string, unknown>;
/** productId is selected for the cursor only: the product object carries it. */
const view = ({ product, ...link }: Row) => {
  delete link.productId;
  return { ...link, product: productView(product) };
};
const inactive = () =>
  new AppError(400, ErrorCode.INVALID_REFERENCE, 'This product is inactive', [
    { field: 'productId', message: 'Inactive product' },
  ]);

/** Customer ↔ product links. Visibility and editability are the customer's (Phase 3 rules); changes go on its timeline. */
@Injectable()
export class CustomerProductsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Oldest first, keyset on (createdAt, productId): the (customer_id, created_at, product_id) index. */
  async list(user: AuthUser, customerId: string, q: CustomerProductsQuery) {
    await findVisible(this.prisma, user, customerId);
    let after = {};
    if (q.cursor) {
      const c = decodeCursor(q.cursor);
      const at = c && new Date(c[0]);
      if (!c || !at || Number.isNaN(at.getTime())) throw new AppError(400, ErrorCode.BAD_REQUEST, 'Invalid cursor');
      after = { createdAt: { gte: at }, OR: [{ createdAt: { gt: at } }, { productId: { gt: c[1] } }] };
    }
    const where = { customerId, ...after };
    const [rows, total] = await Promise.all([
      this.prisma.base.customerProduct.findMany({
        where,
        orderBy: [{ createdAt: 'asc' }, { productId: 'asc' }],
        skip: skipRows(q),
        take: q.limit + 1,
        select,
      }),
      q.page ? this.prisma.base.customerProduct.count({ where }) : undefined,
    ]);
    const page = rows.slice(0, q.limit);
    const last = page.at(-1);
    return new Page(
      page.map(view),
      rows.length > q.limit && last ? encodeCursor(last.createdAt.toISOString(), last.productId) : null,
      total,
    );
  }

  /**
   * Several products at once, one note for all. Products the customer already has are left as they are.
   * All or nothing: an unknown id is a 404, an inactive product a 400.
   */
  async addMany(user: AuthUser, customerId: string, input: CustomerProductsAdd) {
    await findVisible(this.prisma, user, customerId);
    const ids = [...new Set(input.productIds)];
    const products = await this.prisma.base.product.findMany({
      where: { id: { in: ids } },
      select: { id: true, name: true, isActive: true },
    });
    if (products.length !== ids.length) throw productNotFound();
    return this.prisma.tx(async (tx) => {
      const have = new Set(
        (await tx.customerProduct.findMany({ where: { customerId, productId: { in: ids } }, select: { productId: true } }))
          .map((r) => r.productId),
      );
      const fresh = products.filter((p) => !have.has(p.id));
      if (fresh.some((p) => !p.isActive)) throw inactive();
      // skipDuplicates: a concurrent add of the same product is not an error.
      const added = await tx.customerProduct.createManyAndReturn({
        data: fresh.map((p) => ({ customerId, productId: p.id, note: input.note ?? null, createdById: user.id })),
        skipDuplicates: true,
        select: { productId: true },
      });
      const addedIds = new Set(added.map((r) => r.productId));
      const names = fresh.filter((p) => addedIds.has(p.id)).map((p) => p.name);
      if (names.length)
        await tx.customerEvent.createMany({
          data: names.map((name) => ({
            customerId,
            actorId: user.id,
            kind: 'UPDATED' as const,
            meta: { product: { action: 'added', name } },
          })),
        });
      return { added: names.length, skipped: ids.length - names.length };
    });
  }

  /** Adds the product, or changes the note of one already there. Inactive products can't be added. */
  async set(user: AuthUser, customerId: string, productId: string, input: CustomerProductInput) {
    await findVisible(this.prisma, user, customerId);
    const product = await this.prisma.base.product.findUnique({
      where: { id: productId },
      select: { name: true, isActive: true },
    });
    if (!product) throw productNotFound();
    return this.prisma.tx(async (tx) => {
      const key = { customerId_productId: { customerId, productId } };
      const exists = await tx.customerProduct.findUnique({ where: key, select: { note: true } });
      if (!exists && !product.isActive) throw inactive();
      const row = await tx.customerProduct.upsert({
        where: key,
        create: { customerId, productId, note: input.note ?? null, createdById: user.id },
        update: input.note === undefined ? {} : { note: input.note },
        select,
      });
      if (!exists || (input.note !== undefined && input.note !== exists.note))
        await this.event(tx, user, customerId, exists ? 'changed' : 'added', product.name);
      return view(row);
    });
  }

  async remove(user: AuthUser, customerId: string, productId: string) {
    await findVisible(this.prisma, user, customerId);
    await this.prisma.tx(async (tx) => {
      const r = await tx.customerProduct.deleteMany({ where: { customerId, productId } });
      if (!r.count) throw productNotFound();
      const p = await tx.product.findUniqueOrThrow({ where: { id: productId }, select: { name: true } });
      await this.event(tx, user, customerId, 'removed', p.name);
    });
  }

  private event(tx: Tx, user: AuthUser, customerId: string, action: 'added' | 'changed' | 'removed', name: string) {
    return tx.customerEvent.create({
      data: { customerId, actorId: user.id, kind: 'UPDATED', meta: { product: { action, name } } },
    });
  }
}
