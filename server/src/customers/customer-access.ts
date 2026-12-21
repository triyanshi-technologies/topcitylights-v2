import type { AuthUser } from '../auth/auth-user.js';
import { AppError, ErrorCode } from '../common/errors.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { hasPermission } from '../rbac/permission.policy.js';
import type { Permission } from '../rbac/permissions.js';
import { scopeWhere } from '../rbac/scope.js';
import {
  filterWhere,
  type CustomerFilter,
  type CustomerView,
} from './customer.schemas.js';

export const customerNotFound = () =>
  new AppError(404, ErrorCode.CUSTOMER_NOT_FOUND, 'Customer not found');
export const invalidStatus = (
  message = "Not possible in the customer's current status",
) => new AppError(409, ErrorCode.INVALID_STATUS, message);

export function requirePermission(user: AuthUser, permission: Permission) {
  if (!hasPermission(user, permission))
    throw new AppError(403, ErrorCode.FORBIDDEN, `This needs ${permission}`);
}

/** The data scope on the owner. An ownerless customer matches only data scope ALL (scopeWhere returns {}). */
export const inScope = (user: AuthUser) =>
  scopeWhere(user) as Prisma.CustomerWhereInput;

const seesRecycled = (user: AuthUser) => hasPermission(user, 'customer.delete');
const activeInScope = (user: AuthUser): Prisma.CustomerWhereInput => ({
  AND: [{ status: 'ACTIVE' }, inScope(user)],
});

/** Every customer the user may open: ACTIVE in scope, all of the pool, RECYCLED in scope with customer.delete. */
export function visibleWhere(user: AuthUser): Prisma.CustomerWhereInput {
  return {
    OR: [
      activeInScope(user),
      { status: 'POOL' },
      ...(seesRecycled(user)
        ? [{ AND: [{ status: 'RECYCLED' as const }, inScope(user)] }]
        : []),
    ],
  };
}

export function viewWhere(
  user: AuthUser,
  view: CustomerView,
): Prisma.CustomerWhereInput {
  switch (view) {
    case 'active':
      return activeInScope(user);
    case 'pool':
      return { status: 'POOL' };
    case 'recycled':
      if (!seesRecycled(user))
        throw new AppError(
          403,
          ErrorCode.FORBIDDEN,
          'The Recycle Box needs customer.delete',
        );
      return { AND: [{ status: 'RECYCLED' }, inScope(user)] };
    case 'starred':
      return {
        stars: { some: { userId: user.id } },
        OR: [activeInScope(user), { status: 'POOL' }],
      };
  }
}

/** The list, count and export query. */
export const customerWhere = (
  user: AuthUser,
  f: CustomerFilter,
): Prisma.CustomerWhereInput => ({
  AND: [viewWhere(user, f.view), filterWhere(f)],
});

/** The customer if the user may open it; 404 otherwise, never 403, so ids don't reveal what exists. */
export async function findVisible(
  prisma: PrismaService,
  user: AuthUser,
  id: string,
) {
  const c = await prisma.base.customer.findFirst({
    where: { AND: [{ id }, visibleWhere(user)] },
    select: { id: true, status: true, ownerId: true },
  });
  if (!c) throw customerNotFound();
  return c;
}

/** Edits need an ACTIVE customer in scope. Pool and recycled customers are read-only: 409. */
export async function findEditable(
  prisma: PrismaService,
  user: AuthUser,
  id: string,
) {
  const c = await findVisible(prisma, user, id);
  if (c.status !== 'ACTIVE')
    throw invalidStatus('Pool and recycled customers are read-only');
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
