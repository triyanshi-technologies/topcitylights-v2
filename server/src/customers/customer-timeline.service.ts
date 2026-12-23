import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth-user.js';
import { Page } from '../common/api-response.js';
import { AppError, ErrorCode } from '../common/errors.js';
import { pageNumber, skipRows } from '../common/paging.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { findVisible } from './customer-access.js';

const NOTE_KINDS = ['NOTE', 'CALL', 'MEETING', 'VISIT'] as const;
const bigintId = z.string().regex(/^\d{1,18}$/);

export const noteSchema = z.object({
  kind: z.enum(NOTE_KINDS),
  body: z.string().trim().min(1).max(5000),
  /** Backdating is fine; the future is not (a minute of clock skew is). */
  at: z.coerce
    .date()
    .refine(
      (d) => d.getTime() <= Date.now() + 60_000,
      'Can not be in the future',
    )
    .optional(),
});
export const noteUpdateSchema = noteSchema.partial();
export const eventsQuerySchema = z.object({
  cursor: bigintId.optional(),
  page: pageNumber,
  limit: z.coerce.number().int().min(1).max(100).default(25),
});
export const eventIdParam = bigintId;
export type NoteInput = z.infer<typeof noteSchema>;
export type NoteUpdate = z.infer<typeof noteUpdateSchema>;
export type EventsQuery = z.infer<typeof eventsQuerySchema>;

const select = {
  id: true,
  at: true,
  kind: true,
  body: true,
  meta: true,
  actor: { select: { id: true, name: true } },
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.CustomerEventSelect;
type EventRow = Prisma.CustomerEventGetPayload<{ select: typeof select }>;
/** Event ids are bigints: strings in JSON. */
const view = (e: EventRow) => ({ ...e, id: e.id.toString() });

@Injectable()
export class CustomerTimelineService {
  constructor(private readonly prisma: PrismaService) {}

  /** Newest first, keyset on id. */
  async list(user: AuthUser, customerId: string, q: EventsQuery) {
    await findVisible(this.prisma, user, customerId);
    const where = { customerId, ...(q.cursor && { id: { lt: BigInt(q.cursor) } }) };
    const [rows, total] = await Promise.all([
      this.prisma.base.customerEvent.findMany({
        where,
        orderBy: { id: 'desc' },
        skip: skipRows(q),
        take: q.limit + 1,
        select,
      }),
      q.page ? this.prisma.base.customerEvent.count({ where }) : undefined,
    ]);
    const page = rows.slice(0, q.limit);
    return new Page(
      page.map(view),
      rows.length > q.limit ? page.at(-1)!.id.toString() : null,
      total,
    );
  }

  /** A note, call, meeting or visit. Counts as activity on the customer. */
  async add(user: AuthUser, customerId: string, input: NoteInput) {
    await findVisible(this.prisma, user, customerId);
    return this.prisma.tx(async (tx) => {
      const e = await tx.customerEvent.create({
        data: { customerId, actorId: user.id, ...input },
        select,
      });
      await tx.customer.update({
        where: { id: customerId },
        data: { lastActivityAt: new Date() },
      });
      return view(e);
    });
  }

  async edit(
    user: AuthUser,
    customerId: string,
    eventId: string,
    input: NoteUpdate,
  ) {
    await this.findOwnNote(user, customerId, eventId);
    return view(
      await this.prisma.base.customerEvent.update({
        where: { id: BigInt(eventId) },
        data: input,
        select,
      }),
    );
  }

  async remove(user: AuthUser, customerId: string, eventId: string) {
    await this.findOwnNote(user, customerId, eventId);
    await this.prisma.base.customerEvent.delete({
      where: { id: BigInt(eventId) },
    });
  }

  /** Notes are their author's: others get 403. System events are not notes: 404. */
  private async findOwnNote(
    user: AuthUser,
    customerId: string,
    eventId: string,
  ) {
    await findVisible(this.prisma, user, customerId);
    const e = await this.prisma.base.customerEvent.findFirst({
      where: { id: BigInt(eventId), customerId, kind: { in: [...NOTE_KINDS] } },
      select: { actorId: true },
    });
    if (!e) throw new AppError(404, ErrorCode.NOTE_NOT_FOUND, 'Note not found');
    if (e.actorId !== user.id)
      throw new AppError(
        403,
        ErrorCode.FORBIDDEN,
        'Only the author can change a note',
      );
  }
}
