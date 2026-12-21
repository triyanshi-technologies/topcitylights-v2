import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { PrismaService } from '../prisma/prisma.service.js';
import { ISO_COUNTRY_CODES } from './lookup-lists.js';

/** Optional free text: trimmed, `''` clears it (null). */
const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((s) => s || null)
    .nullable()
    .optional();

/** Any IANA zone Intl accepts, aliases included (Intl's list has Asia/Calcutta, not Asia/Kolkata). */
const isTimeZone = (tz: string) => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};

export const companySettingsSchema = z.object({
  crmName: z.string().trim().min(1).max(100).optional(),
  logoUrl: z
    .url({ protocol: /^https$/ })
    .max(2048)
    .nullable()
    .optional(),
  legalName: text(200),
  address: text(255),
  city: text(100),
  state: text(100),
  postalCode: text(20),
  countryCode: z
    .string()
    .trim()
    .toUpperCase()
    .refine((c) => ISO_COUNTRY_CODES.includes(c), 'Unknown country code')
    .nullable()
    .optional(),
  phone: text(30),
  email: z.email().max(254).nullable().optional(),
  website: z
    .url({ protocol: /^https?$/ })
    .max(2048)
    .nullable()
    .optional(),
  timezone: z.string().refine(isTimeZone, 'Unknown timezone').optional(),
  recycleRetentionDays: z.number().int().min(1).max(365).optional(),
});

const omit = { id: true, createdAt: true } as const;

@Injectable()
export class CompanySettingsService {
  constructor(private readonly prisma: PrismaService) {}

  get() {
    return this.prisma.base.companySettings.findUniqueOrThrow({
      where: { id: 1 },
      omit,
    });
  }

  /** What the login page shows. */
  branding() {
    return this.prisma.base.companySettings.findUniqueOrThrow({
      where: { id: 1 },
      select: { crmName: true, logoUrl: true },
    });
  }

  /** Audited by the trigger with the changed fields and the actor. */
  update(input: z.infer<typeof companySettingsSchema>) {
    return this.prisma.db.companySettings.update({
      where: { id: 1 },
      data: input,
      omit,
    });
  }
}
