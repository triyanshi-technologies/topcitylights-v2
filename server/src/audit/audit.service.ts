import { Injectable } from '@nestjs/common';
import { AuthenticationContext } from '@nestjs/authentication';
import { isIP } from 'node:net';
import { Page } from '../common/api-response.js';
import { skipRows } from '../common/paging.js';
import { RequestContext } from '../common/request-context.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

export interface AppEvent {
  /** Dotted name: `auth.login.failed`, `user.invited`, `customer.exported`. */
  action: string;
  entity?: string;
  entityId?: string;
  meta?: Prisma.InputJsonObject;
  /** Defaults to the signed-in user, then the request's actor; `null` forces SYSTEM. */
  actorId?: string | null;
}

export interface AuditQuery {
  actorId?: string;
  action?: string;
  entity?: string;
  entityId?: string;
  from?: Date;
  to?: Date;
  cursor?: string;
  page?: number;
  limit: number;
}

/** A year of audit rows is too many to count or to skip through: page numbers reach this far, filters go further. */
export const MAX_COUNTED = 10_000;

/** Cursor = `<createdAt ISO>_<id>`, opaque to clients. */
export const encodeCursor = (createdAt: Date, id: bigint) => Buffer.from(`${createdAt.toISOString()}_${id}`).toString('base64url');
export function decodeCursor(cursor: string): { createdAt: Date; id: bigint } | null {
  const [iso, id] = Buffer.from(cursor, 'base64url').toString().split('_');
  const createdAt = new Date(iso ?? '');
  if (Number.isNaN(createdAt.getTime()) || !/^\d+$/.test(id ?? '')) return null;
  return { createdAt, id: BigInt(id!) };
}

@Injectable()
export class AuditService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthenticationContext,
  ) {}

  /** Records an app event (logins, exports, sends...). Data changes are logged by the DB trigger. */
  async log(event: AppEvent): Promise<void> {
    const meta = RequestContext.get();
    const actorId = event.actorId !== undefined ? event.actorId : (this.auth.user?.id ?? meta?.actorId ?? null);
    // audit_log has no trigger of its own: the plain client is enough.
    await this.prisma.base.auditLog.create({
      data: {
        actorType: actorId ? 'USER' : 'SYSTEM',
        actorId,
        action: event.action,
        entity: event.entity,
        entityId: event.entityId,
        meta: event.meta,
        ip: meta?.ip && isIP(meta.ip) ? meta.ip : undefined,
        userAgent: meta?.userAgent,
        requestId: meta?.requestId,
      },
    });
  }

  async list(q: AuditQuery) {
    const after = q.cursor ? decodeCursor(q.cursor) : null;
    const where: Prisma.AuditLogWhereInput = {
      actorId: q.actorId,
      action: q.action,
      entity: q.entity,
      entityId: q.entityId,
      createdAt: { gte: q.from, lte: q.to },
      ...(after && {
        OR: [{ createdAt: { lt: after.createdAt } }, { createdAt: after.createdAt, id: { lt: after.id } }],
      }),
    };
    const [rows, total] = await Promise.all([
      this.prisma.base.auditLog.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: skipRows(q),
        take: q.limit + 1,
      }),
      q.page ? this.prisma.base.auditLog.count({ where, take: MAX_COUNTED }) : undefined,
    ]);
    const page = rows.slice(0, q.limit);
    const last = page.at(-1);
    return new Page(
      page.map((r) => ({ ...r, id: r.id.toString() })),
      rows.length > q.limit && last ? encodeCursor(last.createdAt, last.id) : null,
      total,
    );
  }
}
