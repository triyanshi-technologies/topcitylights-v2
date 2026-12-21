import { Injectable } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { AppError, ErrorCode } from '../common/errors.js';
import { findEditable, findVisible } from '../customers/customer-access.js';
import { PrismaService, type Tx } from '../prisma/prisma.service.js';
import { productSelect, productView, type CustomerProductInput } from './product.schemas.js';
import { productNotFound } from './products.service.js';

const select = {
  note: true,
  createdAt: true,
  updatedAt: true,
  createdBy: { select: { id: true, name: true } },
  product: { select: productSelect },
} as const;
type Row = { product: Parameters<typeof productView>[0] } & Record<string, unknown>;
const view = ({ product, ...link }: Row) => ({ ...link, product: productView(product) });

/** Customer ↔ product links. Visibility and editability are the customer's (Phase 3 rules); changes go on its timeline. */
@Injectable()
export class CustomerProductsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(user: AuthUser, customerId: string) {
    await findVisible(this.prisma, user, customerId);
    const rows = await this.prisma.base.customerProduct.findMany({
      where: { customerId },
      orderBy: { createdAt: 'asc' },
      select,
    });
    return rows.map(view);
  }

  /** Adds the product, or changes the note of one already there. Inactive products can't be added. */
  async set(user: AuthUser, customerId: string, productId: string, input: CustomerProductInput) {
    await findEditable(this.prisma, user, customerId);
    const product = await this.prisma.base.product.findUnique({
      where: { id: productId },
      select: { name: true, isActive: true },
    });
    if (!product) throw productNotFound();
    return this.prisma.tx(async (tx) => {
      const key = { customerId_productId: { customerId, productId } };
      const exists = await tx.customerProduct.findUnique({ where: key, select: { note: true } });
      if (!exists && !product.isActive)
        throw new AppError(400, ErrorCode.INVALID_REFERENCE, 'This product is inactive', [
          { field: 'productId', message: 'Inactive product' },
        ]);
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
    await findEditable(this.prisma, user, customerId);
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
