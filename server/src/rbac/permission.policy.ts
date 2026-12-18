import { Policy, Can } from '@nestjs/authorization';
import type { AuthUser } from '../auth/auth-user.js';
import type { Permission } from './permissions.js';

/** Active user whose role grants `permission`. For checks inside a handler (e.g. an optional query flag). */
export const hasPermission = (
  user: AuthUser | null,
  permission: Permission,
): boolean =>
  !!user &&
  user.status === 'ACTIVE' &&
  user.role.permissions.includes(permission);

@Policy()
export class PermissionPolicy {
  /** Active user whose role grants `permission`. Guests and disabled users never pass. */
  has(user: AuthUser | null, permission: Permission): boolean {
    return hasPermission(user, permission);
  }

  /** Any of the given permissions. */
  hasAny(user: AuthUser | null, permissions: Permission[]): boolean {
    return permissions.some((p) => this.has(user, p));
  }
}

/** `@RequirePermission('role.manage')`: 403 unless the user's role has it. */
export const RequirePermission = (
  ...permissions: [Permission, ...Permission[]]
) =>
  permissions.length === 1
    ? Can(PermissionPolicy, 'has', () => [permissions[0]])
    : Can(PermissionPolicy, 'hasAny', () => [permissions]);
