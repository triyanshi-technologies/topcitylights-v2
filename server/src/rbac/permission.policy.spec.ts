import { describe, expect, it } from 'vitest';
import type { AuthUser } from '../auth/auth-user.js';
import { PermissionPolicy } from './permission.policy.js';
import { BUILT_IN_ROLES, isPermission, PERMISSIONS } from './permissions.js';

const user = (permissions: string[], status: AuthUser['status'] = 'ACTIVE'): AuthUser => ({
  id: 'u1',
  email: 'a@b.c',
  name: 'A',
  status,
  departmentId: null,
  role: { id: 'r', name: 'R', isSystem: false, permissions, dataScope: 'OWN' },
  scopeDepartmentIds: [],
});

describe('PermissionPolicy', () => {
  const policy = new PermissionPolicy();

  it('allows a granted permission', () => expect(policy.has(user(['role.manage']), 'role.manage')).toBe(true));
  it('denies a missing permission', () => expect(policy.has(user(['customer.read']), 'role.manage')).toBe(false));
  it('denies guests', () => expect(policy.has(null, 'customer.read')).toBe(false));
  it('denies a disabled user even with the permission', () =>
    expect(policy.has(user(['customer.read'], 'DISABLED'), 'customer.read')).toBe(false));
  it('hasAny passes on one match', () =>
    expect(policy.hasAny(user(['user.manage']), ['role.manage', 'user.manage'])).toBe(true));
});

describe('permissions', () => {
  it('rejects unknown codes', () => {
    expect(isPermission('customer.read')).toBe(true);
    expect(isPermission('customer.fly')).toBe(false);
  });

  it('built-in roles only use known codes, and Admin has all', () => {
    for (const role of BUILT_IN_ROLES) expect(role.permissions.every(isPermission)).toBe(true);
    expect(BUILT_IN_ROLES.find((r) => r.name === 'Admin')!.permissions).toEqual(PERMISSIONS);
  });
});
