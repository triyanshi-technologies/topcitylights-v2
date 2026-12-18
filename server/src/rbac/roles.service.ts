import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { AppError, ErrorCode } from '../common/errors.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { assertAdminRemains, lockAdminChanges } from './admin-guard.js';
import { isPermission } from './permissions.js';

export const roleSchema = z.object({
  name: z.string().trim().min(1).max(60),
  description: z.string().trim().max(300).default(''),
  permissions: z.array(z.string()).max(100),
  dataScope: z.enum(['OWN', 'DEPT', 'DEPT_TREE', 'ALL']),
});
export const roleUpdateSchema = roleSchema.partial();
export const cloneSchema = z.object({ name: z.string().trim().min(1).max(60).optional() });

export type RoleInput = z.infer<typeof roleSchema>;
export type RoleUpdate = z.infer<typeof roleUpdateSchema>;

/** Unique, known permission codes; 400 naming any unknown ones. */
export function checkPermissions(codes: string[]): string[] {
  const unknown = codes.filter((c) => !isPermission(c));
  if (unknown.length) throw new AppError(400, ErrorCode.UNKNOWN_PERMISSION, `Unknown permissions: ${unknown.join(', ')}`, unknown.map((code) => ({ field: 'permissions', message: `Unknown permission: ${code}` })));
  return [...new Set(codes)];
}

const LOCKED = 'Built-in roles cannot be changed. Clone it to make an editable copy.';

@Injectable()
export class RolesService {
  constructor(private readonly prisma: PrismaService) {}

  async list() {
    const roles = await this.prisma.base.role.findMany({
      orderBy: [{ isSystem: 'desc' }, { name: 'asc' }],
      include: { _count: { select: { users: true } } },
    });
    return roles.map(({ _count, ...r }) => ({ ...r, userCount: _count.users }));
  }

  async create(input: RoleInput) {
    return this.prisma.db.role.create({ data: { ...input, permissions: checkPermissions(input.permissions), isSystem: false } });
  }

  async update(id: string, input: RoleUpdate) {
    const role = await this.find(id);
    if (role.isSystem) throw new AppError(403, ErrorCode.ROLE_LOCKED, LOCKED);
    const data = { ...input, ...(input.permissions && { permissions: checkPermissions(input.permissions) }) };
    return this.prisma.tx(async (tx) => {
      await lockAdminChanges(tx);
      const updated = await tx.role.update({ where: { id }, data });
      await assertAdminRemains(tx); // removing user/role management from the last admins' role is refused
      return updated;
    });
  }

  async remove(id: string) {
    const role = await this.find(id);
    if (role.isSystem) throw new AppError(403, ErrorCode.ROLE_LOCKED, LOCKED);
    const users = await this.prisma.base.user.count({ where: { roleId: id } });
    if (users > 0) throw new AppError(409, ErrorCode.ROLE_IN_USE, `Role is assigned to ${users} user(s). Move them to another role first.`);
    await this.prisma.db.role.delete({ where: { id } });
  }

  async clone(id: string, name?: string) {
    const src = await this.find(id);
    return this.prisma.db.role.create({
      data: {
        name: name ?? `${src.name} (copy)`,
        description: src.description,
        permissions: src.permissions,
        dataScope: src.dataScope,
        isSystem: false,
      },
    });
  }

  private async find(id: string) {
    const role = await this.prisma.base.role.findUnique({ where: { id } });
    if (!role) throw new AppError(404, ErrorCode.ROLE_NOT_FOUND, 'Role not found');
    return role;
  }
}
