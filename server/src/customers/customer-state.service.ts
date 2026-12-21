import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth-user.js';
import { AppError, ErrorCode } from '../common/errors.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { CustomerEventKind } from '../generated/prisma/enums.js';
import { PrismaService, type Tx } from '../prisma/prisma.service.js';
import type { Permission } from '../rbac/permissions.js';
import {
  customerNotFound,
  findVisible,
  inScope,
  invalidStatus,
  requireActiveUser,
  requirePermission,
} from './customer-access.js';

export const BULK_ACTIONS = [
  'transfer',
  'release',
  'recycle',
  'restore',
] as const;
type Action = (typeof BULK_ACTIONS)[number];
const NEEDS: Record<Action, Permission> = {
  transfer: 'customer.transfer_pool',
  release: 'customer.transfer_pool',
  recycle: 'customer.delete',
  restore: 'customer.delete',
};

export const transferSchema = z.object({ ownerId: z.uuid() });
export const bulkSchema = z
  .object({
    action: z.enum(BULK_ACTIONS),
    ids: z.array(z.uuid()).min(1).max(1000),
    ownerId: z.uuid().optional(),
  })
  .refine((b) => b.action !== 'transfer' || b.ownerId, {
    message: 'Required for transfer',
    path: ['ownerId'],
  });
export type BulkInput = z.infer<typeof bulkSchema>;

/**
 * Status changes. Each is a guarded UPDATE (expected status + data scope) with its timeline rows,
 * in one transaction: of two racing requests, one changes the row and the other changes nothing.
 */
@Injectable()
export class CustomerStateService {
  constructor(private readonly prisma: PrismaService) {}

  /** Ids out of scope or in the wrong status are skipped, not errors. */
  async bulk(user: AuthUser, input: BulkInput) {
    const ids = [...new Set(input.ids)];
    const done = await this.run(user, input.action, ids, input.ownerId);
    return { done: done.length, skipped: ids.length - done.length };
  }

  /** One customer: 404 when the user can't see it, 409 when its status doesn't allow the action. */
  async one(user: AuthUser, action: Action, id: string, ownerId?: string) {
    if ((await this.run(user, action, [id], ownerId)).length) return;
    await findVisible(this.prisma, user, id);
    throw invalidStatus();
  }

  /** Anyone with customer.update may claim a pool customer; the first claim wins. */
  async claim(user: AuthUser, id: string) {
    const now = new Date();
    const claimed = await this.prisma.tx(async (tx) => {
      const rows = await tx.customer.updateManyAndReturn({
        where: { id, status: 'POOL' },
        data: {
          status: 'ACTIVE',
          ownerId: user.id,
          statusChangedAt: now,
          lastActivityAt: now,
        },
        select: { id: true },
      });
      return (await this.events(tx, user, rows, 'CLAIMED')).length > 0;
    });
    if (claimed) return;
    // Lost the race, or never in the pool. Pool customers are public, so "already claimed" reveals nothing.
    const c = await this.prisma.base.customer.findUnique({
      where: { id },
      select: { status: true },
    });
    if (c?.status === 'ACTIVE')
      throw new AppError(
        409,
        ErrorCode.ALREADY_CLAIMED,
        'Someone else claimed this customer first',
      );
    throw customerNotFound();
  }

  /** Delete forever: Recycle Box customers only, data scope ALL only. Contacts, events and stars cascade. */
  async destroy(user: AuthUser, id: string) {
    if (user.role.dataScope !== 'ALL')
      throw new AppError(
        403,
        ErrorCode.FORBIDDEN,
        'Deleting forever needs access to all customers',
      );
    const { count } = await this.prisma.db.customer.deleteMany({
      where: { id, status: 'RECYCLED' },
    });
    if (count) return;
    await findVisible(this.prisma, user, id);
    throw invalidStatus(
      'Only customers in the Recycle Box can be deleted forever',
    );
  }

  /** The guarded update(s) and their timeline rows. Returns the ids that changed. */
  private async run(
    user: AuthUser,
    action: Action,
    ids: string[],
    ownerId?: string,
  ): Promise<string[]> {
    requirePermission(user, NEEDS[action]);
    if (action === 'transfer') {
      if (!ownerId)
        throw new AppError(
          400,
          ErrorCode.VALIDATION_ERROR,
          'Some fields are invalid',
          [{ field: 'ownerId', message: 'Required for transfer' }],
        );
      await requireActiveUser(this.prisma, ownerId);
    }
    const now = new Date();
    const mine = (
      status: Prisma.CustomerWhereInput['status'],
    ): Prisma.CustomerWhereInput => ({
      AND: [{ id: { in: ids }, status }, inScope(user)],
    });
    return this.prisma.tx(async (tx) => {
      switch (action) {
        case 'transfer':
        case 'release': {
          // ponytail: the previous owners are read just before the guarded update; a change in
          // between only skews the timeline's "from". Lock the rows if that ever matters.
          const before = await tx.customer.findMany({
            where: mine('ACTIVE'),
            select: { id: true, ownerId: true },
          });
          const from = new Map(before.map((b) => [b.id, b.ownerId]));
          const rows = await tx.customer.updateManyAndReturn({
            where: { AND: [mine('ACTIVE'), { id: { in: [...from.keys()] } }] },
            data:
              action === 'transfer'
                ? { ownerId, lastActivityAt: now }
                : { status: 'POOL', ownerId: null, statusChangedAt: now },
            select: { id: true },
          });
          return action === 'transfer'
            ? this.events(tx, user, rows, 'OWNER_CHANGED', (id) => ({
                fromOwnerId: from.get(id) ?? null,
                toOwnerId: ownerId!,
              }))
            : this.events(tx, user, rows, 'RELEASED', (id) => ({
                fromOwnerId: from.get(id) ?? null,
              }));
        }
        case 'recycle': {
          // The owner is kept, so a restore can give the customer back.
          const rows = await tx.customer.updateManyAndReturn({
            where: mine({ in: ['ACTIVE', 'POOL'] }),
            data: { status: 'RECYCLED', statusChangedAt: now },
            select: { id: true },
          });
          return this.events(tx, user, rows, 'RECYCLED');
        }
        case 'restore': {
          // Back to the owner while they are still active; otherwise to the pool.
          const toOwner = await tx.customer.updateManyAndReturn({
            where: { AND: [mine('RECYCLED'), { owner: { status: 'ACTIVE' } }] },
            data: { status: 'ACTIVE', statusChangedAt: now },
            select: { id: true },
          });
          const toPool = await tx.customer.updateManyAndReturn({
            where: mine('RECYCLED'),
            data: { status: 'POOL', ownerId: null, statusChangedAt: now },
            select: { id: true },
          });
          return [
            ...(await this.events(tx, user, toOwner, 'RESTORED', () => ({
              to: 'ACTIVE',
            }))),
            ...(await this.events(tx, user, toPool, 'RESTORED', () => ({
              to: 'POOL',
            }))),
          ];
        }
      }
    });
  }

  /** One multi-row insert of timeline rows; returns the ids. */
  private async events(
    tx: Tx,
    user: AuthUser,
    rows: { id: string }[],
    kind: CustomerEventKind,
    meta?: (id: string) => Prisma.InputJsonObject,
  ) {
    const ids = rows.map((r) => r.id);
    if (ids.length)
      await tx.customerEvent.createMany({
        data: ids.map((customerId) => ({
          customerId,
          actorId: user.id,
          kind,
          meta: meta?.(customerId),
        })),
      });
    return ids;
  }
}
