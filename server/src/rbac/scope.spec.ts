import { describe, expect, it } from 'vitest';
import type { AuthUser } from '../auth/auth-user.js';
import type { DataScope } from '../generated/prisma/enums.js';
import { scopeWhere } from './scope.js';

const user = (dataScope: DataScope, departmentId: string | null = 'd1', scopeDepartmentIds: string[] = []): AuthUser => ({
  id: 'u1',
  email: 'a@b.c',
  name: 'A',
  status: 'ACTIVE',
  departmentId,
  role: { id: 'r', name: 'R', isSystem: false, permissions: [], dataScope },
  scopeDepartmentIds,
});

describe('scopeWhere', () => {
  it('ALL: no filter', () => expect(scopeWhere(user('ALL'))).toEqual({}));

  it('OWN: owner is the user', () => expect(scopeWhere(user('OWN'))).toEqual({ ownerId: 'u1' }));

  it('DEPT: owner is in one of the scope departments', () =>
    expect(scopeWhere(user('DEPT', 'd1', ['d1']))).toEqual({ owner: { departmentId: { in: ['d1'] } } }));

  it('DEPT_TREE: owner is in the subtree', () =>
    expect(scopeWhere(user('DEPT_TREE', 'd1', ['d1', 'd2']))).toEqual({ owner: { departmentId: { in: ['d1', 'd2'] } } }));

  it('DEPT without a department falls back to OWN', () =>
    expect(scopeWhere(user('DEPT', null, []))).toEqual({ ownerId: 'u1' }));

  it('uses custom field names', () =>
    expect(scopeWhere(user('OWN'), { ownerField: 'assigneeId', ownerRelation: 'assignee' })).toEqual({ assigneeId: 'u1' }));
});
