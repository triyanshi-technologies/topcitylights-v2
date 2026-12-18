import { describe, expect, it, vi } from 'vitest';
import { assertAdminRemains } from './admin-guard.js';
import { RolesService } from './roles.service.js';

function setup(role: object | null, userCount = 0) {
  const tx = {
    role: { update: vi.fn().mockResolvedValue({}) },
    user: { count: vi.fn().mockResolvedValue(1) },
    $executeRaw: vi.fn(),
  };
  const prisma = {
    base: {
      role: { findUnique: vi.fn().mockResolvedValue(role) },
      user: { count: vi.fn().mockResolvedValue(userCount) },
    },
    db: {
      role: { create: vi.fn((a) => Promise.resolve(a.data)), delete: vi.fn() },
    },
    tx: vi.fn((fn) => fn(tx)),
  } as any;
  return { svc: new RolesService(prisma), prisma, tx };
}

const custom = {
  id: 'r1',
  name: 'Sales+',
  description: 'd',
  isSystem: false,
  permissions: ['customer.read'],
  dataScope: 'OWN',
};
const builtIn = { ...custom, name: 'Admin', isSystem: true };

describe('RolesService', () => {
  it('refuses to update or delete a built-in role', async () => {
    const { svc } = setup(builtIn);
    await expect(svc.update('r1', { name: 'x' })).rejects.toMatchObject({
      status: 403,
      errorCode: 'ROLE_LOCKED',
    });
    await expect(svc.remove('r1')).rejects.toMatchObject({
      status: 403,
      errorCode: 'ROLE_LOCKED',
    });
  });

  it('refuses to delete a role still assigned to users', async () => {
    const { svc } = setup(custom, 3);
    await expect(svc.remove('r1')).rejects.toMatchObject({
      status: 409,
      errorCode: 'ROLE_IN_USE',
    });
  });

  it('rejects unknown permission codes', async () => {
    const { svc } = setup(null);
    await expect(
      svc.create({
        name: 'X',
        description: '',
        permissions: ['customer.read', 'nope'],
        dataScope: 'OWN',
      }),
    ).rejects.toMatchObject({
      status: 400,
      errorCode: 'UNKNOWN_PERMISSION',
      response: {
        details: [
          { field: 'permissions', message: expect.stringContaining('nope') },
        ],
      },
    });
  });

  it('dedupes permissions on create', async () => {
    const { svc } = setup(null);
    const role = await svc.create({
      name: 'X',
      description: '',
      permissions: ['customer.read', 'customer.read'],
      dataScope: 'OWN',
    });
    expect(role.permissions).toEqual(['customer.read']);
    expect(role.isSystem).toBe(false);
  });

  it('clones a built-in role into an editable custom one', async () => {
    const { svc } = setup(builtIn);
    const copy = await svc.clone('r1');
    expect(copy).toMatchObject({
      name: 'Admin (copy)',
      isSystem: false,
      permissions: builtIn.permissions,
      dataScope: 'OWN',
    });
  });

  it('updates a custom role inside the admin-lock transaction', async () => {
    const { svc, tx } = setup(custom);
    await svc.update('r1', { permissions: ['customer.read'] });
    expect(tx.$executeRaw).toHaveBeenCalled();
    expect(tx.user.count).toHaveBeenCalled();
  });
});

describe('assertAdminRemains', () => {
  it('throws when no active admin is left', async () => {
    const tx = { user: { count: vi.fn().mockResolvedValue(0) } } as any;
    await expect(assertAdminRemains(tx)).rejects.toMatchObject({
      status: 409,
      errorCode: 'LAST_ADMIN',
    });
  });
});
