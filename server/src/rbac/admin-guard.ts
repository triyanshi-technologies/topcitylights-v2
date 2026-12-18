import { AppError, ErrorCode } from '../common/errors.js';
import type { Tx } from '../prisma/prisma.service.js';

/** Abilities that make someone an administrator: losing the last one locks everyone out. */
export const ADMIN_PERMISSIONS = ['user.manage', 'role.manage'];
const ADMIN_LOCK = 7_310_001; // arbitrary advisory-lock key for admin-affecting changes

/** First statement of any transaction that can remove an admin: serializes them. */
export async function lockAdminChanges(tx: Tx) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(${ADMIN_LOCK}::bigint)`;
}

/** Last statement: throws (rolling the transaction back) if no active admin is left. */
export async function assertAdminRemains(tx: Tx) {
  const admins = await tx.user.count({
    where: { status: 'ACTIVE', role: { permissions: { hasEvery: ADMIN_PERMISSIONS } } },
  });
  if (admins === 0) throw new AppError(409, ErrorCode.LAST_ADMIN, 'At least one active user must keep user and role management');
}
