import type { AuthUser } from '../auth/auth-user.js';
import { AppError, ErrorCode } from '../common/errors.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { hasPermission } from '../rbac/permission.policy.js';
import type { Permission } from '../rbac/permissions.js';
import { scopeWhere } from '../rbac/scope.js';
import { filterWhere, type CustomerFilter } from './customer.schemas.js';

export const customerNotFound = () =>
  new AppError(404, ErrorCode.CUSTOMER_NOT_FOUND, 'Customer not found');
export function requirePermission(user: AuthUser, permission: Permission) {
  if (!hasPermission(user, permission))
    throw new AppError(403, ErrorCode.FORBIDDEN, `This needs ${permission}`);
}

/** Every customer the user may open, edit or delete: its owner is in the user's data scope. */
export const visibleWhere = (user: AuthUser) =>
  scopeWhere(user) as Prisma.CustomerWhereInput;

/** The list, count and export query. */
export const customerWhere = (
  user: AuthUser,
  f: CustomerFilter,
): Prisma.CustomerWhereInput => ({
  AND: [visibleWhere(user), filterWhere(f)],
});

/** The customer if the user may open it; 404 otherwise, never 403, so ids don't reveal what exists. */
export async function findVisible(
  prisma: PrismaService,
  user: AuthUser,
  id: string,
) {
  const c = await prisma.base.customer.findFirst({
    where: { AND: [{ id }, visibleWhere(user)] },
    select: { id: true, ownerId: true },
  });
  if (!c) throw customerNotFound();
  return c;
}

export async function requireActiveUser(prisma: PrismaService, id: string) {
  const u = await prisma.base.user.findFirst({
    where: { id, status: 'ACTIVE' },
    select: { id: true },
  });
  if (!u)
    throw new AppError(
      400,
      ErrorCode.INVALID_REFERENCE,
      'The owner must be an active user',
      [{ field: 'ownerId', message: 'Not an active user' }],
    );
}

/** New customers get the first active Type by sort order: "Lead" unless an admin reorders the list. */
export async function defaultTypeId(prisma: PrismaService) {
  const v = await prisma.base.lookupValue.findFirst({
    where: { list: 'TYPE', isActive: true },
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    select: { id: true },
  });
  return v?.id ?? null;
}
