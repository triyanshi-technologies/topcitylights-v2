import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth-user.js';
import { AppError, ErrorCode } from '../common/errors.js';
import { PrismaService, type Tx } from '../prisma/prisma.service.js';
import { findEditable, findVisible } from './customer-access.js';
import { email, phone, text } from './customer.schemas.js';

export const contactSchema = z.object({
  name: z.string().trim().min(1, 'Required').max(200),
  title: text(100),
  email,
  phone,
  mobile: phone,
  isPrimary: z.boolean().optional(),
});
/** `isPrimary: true` moves the primary here. It is never unset directly: choose another contact instead. */
export const contactUpdateSchema = contactSchema
  .partial()
  .extend({ isPrimary: z.literal(true).optional() });
export type ContactInput = z.infer<typeof contactSchema>;
export type ContactUpdate = z.infer<typeof contactUpdateSchema>;

const OMIT = { omit: { customerId: true } } as const;
const ORDER = [{ isPrimary: 'desc' as const }, { createdAt: 'asc' as const }];

/** At most one primary per customer (a partial unique index backs it). Changes go on the timeline. */
@Injectable()
export class CustomerContactsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(user: AuthUser, customerId: string) {
    await findVisible(this.prisma, user, customerId);
    return this.prisma.base.customerContact.findMany({
      where: { customerId },
      orderBy: ORDER,
      ...OMIT,
    });
  }

  /** The first contact becomes the primary. */
  async add(user: AuthUser, customerId: string, input: ContactInput) {
    await findEditable(this.prisma, user, customerId);
    const { isPrimary, ...data } = input;
    return this.prisma.tx(async (tx) => {
      const first =
        (await tx.customerContact.count({ where: { customerId } })) === 0;
      if (isPrimary && !first) await this.unsetPrimary(tx, customerId);
      const c = await tx.customerContact.create({
        data: { ...data, customerId, isPrimary: first || isPrimary === true },
        ...OMIT,
      });
      await this.event(tx, user, customerId, 'added', c.name);
      return c;
    });
  }

  async update(
    user: AuthUser,
    customerId: string,
    contactId: string,
    input: ContactUpdate,
  ) {
    await findEditable(this.prisma, user, customerId);
    return this.prisma.tx(async (tx) => {
      await this.find(tx, customerId, contactId);
      if (input.isPrimary) await this.unsetPrimary(tx, customerId);
      const c = await tx.customerContact.update({
        where: { id: contactId },
        data: input,
        ...OMIT,
      });
      await this.event(tx, user, customerId, 'changed', c.name);
      return c;
    });
  }

  /** Removing the primary promotes the oldest remaining contact. */
  async remove(user: AuthUser, customerId: string, contactId: string) {
    await findEditable(this.prisma, user, customerId);
    await this.prisma.tx(async (tx) => {
      const c = await this.find(tx, customerId, contactId);
      await tx.customerContact.delete({ where: { id: contactId } });
      if (c.isPrimary) {
        const next = await tx.customerContact.findFirst({
          where: { customerId },
          orderBy: { createdAt: 'asc' },
          select: { id: true },
        });
        if (next)
          await tx.customerContact.update({
            where: { id: next.id },
            data: { isPrimary: true },
          });
      }
      await this.event(tx, user, customerId, 'removed', c.name);
    });
  }

  private unsetPrimary(tx: Tx, customerId: string) {
    return tx.customerContact.updateMany({
      where: { customerId, isPrimary: true },
      data: { isPrimary: false },
    });
  }

  private async find(tx: Tx, customerId: string, contactId: string) {
    const c = await tx.customerContact.findFirst({
      where: { id: contactId, customerId },
      select: { name: true, isPrimary: true },
    });
    if (!c)
      throw new AppError(404, ErrorCode.CONTACT_NOT_FOUND, 'Contact not found');
    return c;
  }

  private event(
    tx: Tx,
    user: AuthUser,
    customerId: string,
    action: 'added' | 'changed' | 'removed',
    name: string,
  ) {
    return tx.customerEvent.create({
      data: {
        customerId,
        actorId: user.id,
        kind: 'UPDATED',
        meta: { contact: { action, name } },
      },
    });
  }
}
