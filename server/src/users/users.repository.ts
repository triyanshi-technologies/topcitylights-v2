import { Injectable } from '@nestjs/common';
import type { PasswordResetAccount } from '@nestjs/authentication';
import type { AuthUser } from '../auth/auth-user.js';
import { subtreeIds } from '../departments/department-tree.js';
import { PrismaService } from '../prisma/prisma.service.js';

const authSelect = {
  id: true,
  email: true,
  name: true,
  status: true,
  departmentId: true,
  role: {
    select: {
      id: true,
      name: true,
      isSystem: true,
      permissions: true,
      dataScope: true,
    },
  },
} as const;

/** The only place that reads or writes password hashes. */
@Injectable()
export class UsersRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** The current user for a session: active only, role and data scope fresh from the DB. */
  async findAuthUser(id: string): Promise<AuthUser | null> {
    const user = await this.prisma.base.user.findFirst({
      where: { id, status: 'ACTIVE' },
      select: authSelect,
    });
    return user && this.withScope(user);
  }

  /** For password sign-in: active users only. Missing = wrong credentials. */
  async findCredentials(
    email: string,
  ): Promise<{ user: AuthUser; passwordHash: string | null } | null> {
    const row = await this.prisma.base.user.findFirst({
      where: { email, status: 'ACTIVE' },
      select: { ...authSelect, passwordHash: true },
    });
    if (!row) return null;
    const { passwordHash, ...user } = row;
    return { user: await this.withScope(user), passwordHash };
  }

  /** For "forgot password": invited users may use it too (it sets their first password). */
  async findForReset(email: string): Promise<PasswordResetAccount | null> {
    return this.prisma.base.user.findFirst({
      where: { email, status: { in: ['ACTIVE', 'INVITED'] } },
      select: { id: true, email: true, passwordHash: true },
    });
  }

  /** Stores a new hash; an INVITED user becomes ACTIVE. Audited by the trigger (hash redacted). */
  async setPassword(id: string, passwordHash: string): Promise<void> {
    await this.prisma.tx(async (tx) => {
      await tx.user.update({ where: { id }, data: { passwordHash } });
      await tx.user.updateMany({
        where: { id, status: 'INVITED' },
        data: { status: 'ACTIVE' },
      });
    });
  }

  async findPasswordHash(id: string): Promise<string | null> {
    const u = await this.prisma.base.user.findUnique({
      where: { id },
      select: { passwordHash: true },
    });
    return u?.passwordHash ?? null;
  }

  async updatePasswordHash(id: string, passwordHash: string): Promise<void> {
    await this.prisma.db.user.update({ where: { id }, data: { passwordHash } });
  }

  async markLogin(id: string): Promise<void> {
    await this.prisma.base.user.update({
      where: { id },
      data: { lastLoginAt: new Date() },
    });
  }

  private async withScope(
    user: Omit<AuthUser, 'scopeDepartmentIds'>,
  ): Promise<AuthUser> {
    const { dataScope } = user.role;
    let scopeDepartmentIds: string[] = [];
    if (user.departmentId && dataScope === 'DEPT')
      scopeDepartmentIds = [user.departmentId];
    if (user.departmentId && dataScope === 'DEPT_TREE')
      scopeDepartmentIds = await subtreeIds(
        this.prisma.base,
        user.departmentId,
      );
    return { ...user, scopeDepartmentIds };
  }
}
