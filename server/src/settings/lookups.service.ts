import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { AppError, ErrorCode } from '../common/errors.js';
import type { LookupList } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { listFromSlug } from './lookup-lists.js';

const name = z.string().trim().min(1).max(100);
const code = z.string().trim().min(1).max(20).nullable();
const sortOrder = z.number().int().min(0).max(100_000);

export const lookupCreateSchema = z.object({
  name,
  code: code.default(null),
  sortOrder: sortOrder.default(0),
});
export const lookupUpdateSchema = z.object({
  name: name.optional(),
  code: code.optional(),
  sortOrder: sortOrder.optional(),
  isActive: z.boolean().optional(),
});
export const lookupQuerySchema = z.object({
  all: z.stringbool().default(false),
});

const select = {
  id: true,
  name: true,
  code: true,
  isActive: true,
  sortOrder: true,
} as const;

@Injectable()
export class LookupsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Active values in display order; `all` adds the inactive ones. */
  list(slug: string, all: boolean) {
    const list = this.resolve(slug);
    return this.prisma.base.lookupValue.findMany({
      where: { list, ...(all ? {} : { isActive: true }) },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      select,
    });
  }

  /** A duplicate name or code hits a unique index: 409 ALREADY_EXISTS (HttpErrorFilter). */
  create(slug: string, input: z.infer<typeof lookupCreateSchema>) {
    return this.prisma.db.lookupValue.create({
      data: { list: this.resolve(slug), ...input },
      select,
    });
  }

  async update(
    slug: string,
    id: string,
    input: z.infer<typeof lookupUpdateSchema>,
  ) {
    await this.find(slug, id);
    return this.prisma.db.lookupValue.update({
      where: { id },
      data: input,
      select,
    });
  }

  /** Values used by records are protected by their foreign keys: 409 IN_USE. */
  async remove(slug: string, id: string) {
    await this.find(slug, id);
    await this.prisma.db.lookupValue.delete({ where: { id } });
  }

  private resolve(slug: string): LookupList {
    const list = listFromSlug(slug);
    if (!list)
      throw new AppError(
        404,
        ErrorCode.LOOKUP_NOT_FOUND,
        `Unknown list: ${slug}`,
      );
    return list;
  }

  /** The id must belong to the list in the URL. */
  private async find(slug: string, id: string) {
    const found = await this.prisma.base.lookupValue.findFirst({
      where: { id, list: this.resolve(slug) },
      select: { id: true },
    });
    if (!found)
      throw new AppError(
        404,
        ErrorCode.LOOKUP_NOT_FOUND,
        'Value not found in this list',
      );
  }
}
