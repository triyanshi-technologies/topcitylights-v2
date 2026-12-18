import { Policy, Can } from '@nestjs/authorization';
import type { AuthUser } from '../auth/auth-user.js';
import type { Permission } from './permissions.js';

@Policy()
export class PermissionPolicy {
  /** Active user whose role grants `permission`. Guests and disabled users never pass. */
  has(user: AuthUser | null, permission: Permission): boolean {
    return !!user && user.status === 'ACTIVE' && user.role.permissions.includes(permission);
  }

  /** Any of the given permissions. */
  hasAny(user: AuthUser | null, permissions: Permission[]): boolean {
    return permissions.some((p) => this.has(user, p));
  }
}

/** `@RequirePermission('role.manage')`: 403 unless the user's role has it. */
export const RequirePermission = (...permissions: [Permission, ...Permission[]]) =>
  permissions.length === 1
    ? Can(PermissionPolicy, 'has', () => [permissions[0]])
    : Can(PermissionPolicy, 'hasAny', () => [permissions]);
