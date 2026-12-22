import type { AuthUser } from '../auth/auth-user.js';

/**
 * Prisma `where` limiting a query to the records the user's role may see: their own (OWN) or all.
 * Combine it with the query's own filters: `{ AND: [scopeWhere(user), filters] }`.
 */
export function scopeWhere(user: AuthUser, ownerField = 'ownerId') {
  return user.role.dataScope === 'ALL' ? {} : { [ownerField]: user.id };
}
