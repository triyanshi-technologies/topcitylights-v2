import type { AuthUser } from '../auth/auth-user.js';

export interface ScopeFields {
  /** Column holding the owning user's id. Default `ownerId`. */
  ownerField?: string;
  /** Relation to the owning user, to filter by their department. Default `owner`. */
  ownerRelation?: string;
}

/**
 * Prisma `where` limiting a query to the records the user's role may see.
 * Combine it with the query's own filters: `{ AND: [scopeWhere(user), filters] }`.
 */
export function scopeWhere(user: AuthUser, { ownerField = 'ownerId', ownerRelation = 'owner' }: ScopeFields = {}) {
  const scope = user.role.dataScope;
  if (scope === 'ALL') return {};
  if (scope === 'OWN' || user.scopeDepartmentIds.length === 0) return { [ownerField]: user.id };
  return { [ownerRelation]: { departmentId: { in: user.scopeDepartmentIds } } };
}
