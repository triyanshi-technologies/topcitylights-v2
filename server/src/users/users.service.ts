import { Injectable } from '@nestjs/common';
import { SessionService } from '@nestjs/authentication';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth-user.js';
import { InvitesService } from '../auth/invites.service.js';
import { email } from '../auth/schemas.js';
import { AppError, ErrorCode } from '../common/errors.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { assertAdminRemains, lockAdminChanges } from '../rbac/admin-guard.js';

export const createUserSchema = z.object({
  email,
  name: z.string().trim().min(1).max(100),
  roleId: z.uuid(),
  departmentId: z.uuid().nullable().default(null),
});
export const updateUserSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  roleId: z.uuid().optional(),
  departmentId: z.uuid().nullable().optional(),
});

const listSelect = {
  id: true,
  email: true,
  name: true,
  status: true,
  departmentId: true,
  lastLoginAt: true,
  createdAt: true,
  googleSub: true,
  role: { select: { id: true, name: true } },
} as const;

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly invites: InvitesService,
    private readonly sessions: SessionService,
  ) {}

  async list() {
    const [users, mfa] = await Promise.all([
      this.prisma.base.user.findMany({
        select: listSelect,
        orderBy: { name: 'asc' },
      }),
      this.prisma.base.mfaTotp.findMany({
        where: { confirmed: true },
        select: { userId: true },
      }),
    ]);
    const withMfa = new Set(mfa.map((m) => m.userId));
    return users.map(({ googleSub, ...u }) => ({
      ...u,
      googleLinked: !!googleSub,
      mfaEnabled: withMfa.has(u.id),
    }));
  }

  /** Creates an INVITED user and emails the invite. `inviteSent: false` means the admin should resend. */
  async create(input: z.infer<typeof createUserSchema>, by: AuthUser) {
    await this.checkRefs(input.roleId, input.departmentId);
    const user = await this.prisma.db.user.create({
      data: { ...input, status: 'INVITED' },
      select: { id: true, email: true, name: true, status: true },
    });
    const inviteSent = await this.invites.send(user, by.name);
    return { ...user, inviteSent };
  }

  async update(id: string, input: z.infer<typeof updateUserSchema>) {
    await this.find(id);
    await this.checkRefs(input.roleId, input.departmentId);
    return this.prisma.tx(async (tx) => {
      await lockAdminChanges(tx);
      const user = await tx.user.update({
        where: { id },
        data: input,
        select: listSelect,
      });
      if (input.roleId) await assertAdminRemains(tx); // can't move the last admin to a weaker role
      const { googleSub, ...rest } = user;
      return { ...rest, googleLinked: !!googleSub };
    });
  }

  /** Disables the account and ends every session it has. */
  async disable(id: string, by: AuthUser) {
    if (id === by.id)
      throw new AppError(
        400,
        ErrorCode.CANNOT_DISABLE_SELF,
        'You cannot disable your own account',
      );
    await this.find(id);
    await this.prisma.tx(async (tx) => {
      await lockAdminChanges(tx);
      await tx.user.update({ where: { id }, data: { status: 'DISABLED' } });
      await assertAdminRemains(tx);
    });
    await this.sessions.revokeAll(id);
  }

  /** Back to ACTIVE if the user can sign in (password or Google), else back to INVITED. */
  async enable(id: string) {
    const user = await this.find(id);
    if (user.status !== 'DISABLED') return;
    const canSignIn = !!user.passwordHash || !!user.googleSub;
    await this.prisma.db.user.update({
      where: { id },
      data: { status: canSignIn ? 'ACTIVE' : 'INVITED' },
    });
  }

  async resendInvite(id: string, by: AuthUser) {
    const user = await this.find(id);
    if (user.status !== 'INVITED')
      throw new AppError(
        409,
        ErrorCode.INVITE_ALREADY_ACCEPTED,
        'This user has already accepted the invite',
      );
    return { inviteSent: await this.invites.send(user, by.name) };
  }

  private async find(id: string) {
    const user = await this.prisma.base.user.findUnique({
      where: { id },
      select: {
        id: true,
        email: true,
        name: true,
        status: true,
        passwordHash: true,
        googleSub: true,
      },
    });
    if (!user)
      throw new AppError(404, ErrorCode.USER_NOT_FOUND, 'User not found');
    return user;
  }

  /** 400 (not a FK 409) for a role or department that doesn't exist. */
  private async checkRefs(roleId?: string, departmentId?: string | null) {
    const [role, dept] = await Promise.all([
      roleId
        ? this.prisma.base.role.findUnique({
            where: { id: roleId },
            select: { id: true },
          })
        : true,
      departmentId
        ? this.prisma.base.department.findUnique({
            where: { id: departmentId },
            select: { id: true },
          })
        : true,
    ]);
    if (!role)
      throw new AppError(400, ErrorCode.INVALID_REFERENCE, 'Role not found', [
        { field: 'roleId', message: 'Role not found' },
      ]);
    if (!dept)
      throw new AppError(
        400,
        ErrorCode.INVALID_REFERENCE,
        'Department not found',
        [{ field: 'departmentId', message: 'Department not found' }],
      );
  }
}
