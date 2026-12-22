import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth-user.js';
import { AppError, ErrorCode } from '../common/errors.js';
import type { Permission } from '../rbac/permissions.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  customerNotFound,
  requireActiveUser,
  requirePermission,
  visibleWhere,
} from './customer-access.js';

export const BULK_ACTIONS = ['transfer', 'delete'] as const;
type Action = (typeof BULK_ACTIONS)[number];
const NEEDS: Record<Action, Permission> = {
  transfer: 'customer.transfer',
  delete: 'customer.delete',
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
 * Owner changes and deletes. Each runs on the customers in the user's data scope only, in one
 * transaction: of two racing requests, the second finds nothing left to change.
 */
@Injectable()
export class CustomerStateService {
  constructor(private readonly prisma: PrismaService) {}

  /** Ids out of scope (or already deleted) are skipped, not errors. */
  async bulk(user: AuthUser, input: BulkInput) {
    const ids = [...new Set(input.ids)];
    const done = await this.run(user, input.action, ids, input.ownerId);
    return { done, skipped: ids.length - done };
  }

  /** One customer: 404 when the user can't see it. */
  async one(user: AuthUser, action: Action, id: string, ownerId?: string) {
    if (!(await this.run(user, action, [id], ownerId)))
      throw customerNotFound();
  }

  /** Returns how many customers changed. */
  private async run(
    user: AuthUser,
    action: Action,
    ids: string[],
    ownerId?: string,
  ): Promise<number> {
    requirePermission(user, NEEDS[action]);
    const mine = { AND: [{ id: { in: ids } }, visibleWhere(user)] };

    if (action === 'delete') {
      // Permanent. Contacts, timeline and product links cascade; the audit trigger keeps each row.
      const { count } = await this.prisma.db.customer.deleteMany({
        where: mine,
      });
      return count;
    }

    if (!ownerId)
      throw new AppError(
        400,
        ErrorCode.VALIDATION_ERROR,
        'Some fields are invalid',
        [{ field: 'ownerId', message: 'Required for transfer' }],
      );
    await requireActiveUser(this.prisma, ownerId);
    const now = new Date();
    return this.prisma.tx(async (tx) => {
      // Known limit: the previous owners are read just before the update; a change in between
      // only skews the timeline's "from". Lock the rows if that ever matters.
      const before = await tx.customer.findMany({
        where: mine,
        select: { id: true, ownerId: true },
      });
      const from = new Map(before.map((b) => [b.id, b.ownerId]));
      const rows = await tx.customer.updateManyAndReturn({
        where: { AND: [mine, { id: { in: [...from.keys()] } }] },
        data: { ownerId, lastActivityAt: now },
        select: { id: true },
      });
      if (rows.length)
        await tx.customerEvent.createMany({
          data: rows.map(({ id }) => ({
            customerId: id,
            actorId: user.id,
            kind: 'OWNER_CHANGED' as const,
            meta: { fromOwnerId: from.get(id) ?? null, toOwnerId: ownerId },
          })),
        });
      return rows.length;
    });
  }
}
