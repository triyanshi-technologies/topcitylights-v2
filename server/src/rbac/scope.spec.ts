import { describe, expect, it } from 'vitest';
import type { AuthUser } from '../auth/auth-user.js';
import type { DataScope } from '../generated/prisma/enums.js';
import { scopeWhere } from './scope.js';

const user = (dataScope: DataScope): AuthUser => ({
  id: 'u1',
  email: 'a@b.c',
  name: 'A',
  status: 'ACTIVE',
  role: { id: 'r', name: 'R', isSystem: false, permissions: [], dataScope },
});

describe('scopeWhere', () => {
  it('ALL: no filter', () => expect(scopeWhere(user('ALL'))).toEqual({}));

  it('OWN: owner is the user', () =>
    expect(scopeWhere(user('OWN'))).toEqual({ ownerId: 'u1' }));

  it('uses a custom owner field', () =>
    expect(scopeWhere(user('OWN'), 'assigneeId')).toEqual({
      assigneeId: 'u1',
    }));
});
