import { Injectable } from '@nestjs/common';
import { MfaService } from '@nestjs/authentication';
import { z } from 'zod';
import { AuditService } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth-user.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { LoginHistoryService } from './login-history.service.js';

export const profileUpdateSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  phone: z
    .string()
    .trim()
    .regex(/^(\+?[\d\s()-]{3,30})?$/, 'Use digits, spaces, +, - and ()')
    .transform((s) => s || null)
    .nullable()
    .optional(),
  avatarUrl: z
    .url({ protocol: /^https$/ })
    .max(2048)
    .nullable()
    .optional(),
});

@Injectable()
export class ProfileService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mfa: MfaService,
    private readonly history: LoginHistoryService,
    private readonly audit: AuditService,
  ) {}

  async me(user: AuthUser) {
    const [row, mfaEnabled, lastLogin] = await Promise.all([
      this.prisma.base.user.findUniqueOrThrow({
        where: { id: user.id },
        select: {
          name: true,
          phone: true,
          avatarUrl: true,
          department: { select: { id: true, name: true } },
        },
      }),
      this.mfa.isEnrolled(user.id),
      this.history.lastLogin(user.id),
    ]);
    return {
      id: user.id,
      email: user.email,
      name: row.name,
      phone: row.phone,
      avatarUrl: row.avatarUrl,
      departmentId: user.departmentId,
      department: row.department,
      role: {
        id: user.role.id,
        name: user.role.name,
        dataScope: user.role.dataScope,
      },
      permissions: user.role.permissions,
      mfaEnabled,
      lastLogin,
    };
  }

  /** Name, phone, avatar only: email, role and department are admin changes (PATCH /users/:id). */
  async update(user: AuthUser, input: z.infer<typeof profileUpdateSchema>) {
    await this.prisma.db.user.update({ where: { id: user.id }, data: input });
    await this.audit.log({
      action: 'user.profile_updated',
      entity: 'users',
      entityId: user.id,
      meta: { fields: Object.keys(input) },
    });
    return this.me(user);
  }
}
