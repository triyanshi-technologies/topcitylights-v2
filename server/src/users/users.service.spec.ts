import { describe, expect, it, vi } from 'vitest';
import type { AuthUser } from '../auth/auth-user.js';
import { UsersService } from './users.service.js';

const admin = { id: 'admin', name: 'Admin' } as AuthUser;

function setup(
  user: object | null = {
    id: 'u1',
    status: 'ACTIVE',
    passwordHash: 'h',
    googleSub: null,
  },
  admins = 1,
) {
  const tx = {
    user: {
      update: vi.fn().mockResolvedValue({ googleSub: null }),
      count: vi.fn().mockResolvedValue(admins),
    },
    $executeRaw: vi.fn(),
  };
  const prisma = {
    base: {
      user: { findUnique: vi.fn().mockResolvedValue(user) },
      role: { findUnique: vi.fn().mockResolvedValue({ id: 'r' }) },
      department: { findUnique: vi.fn().mockResolvedValue({ id: 'd' }) },
    },
    db: {
      user: {
        create: vi
          .fn()
          .mockResolvedValue({
            id: 'new',
            email: 'n@x.io',
            name: 'N',
            status: 'INVITED',
          }),
        update: vi.fn(),
      },
    },
    tx: vi.fn((fn) => fn(tx)),
  } as any;
  const invites = { send: vi.fn().mockResolvedValue(true) } as any;
  const sessions = { revokeAll: vi.fn() } as any;
  return {
    svc: new UsersService(prisma, invites, sessions),
    prisma,
    invites,
    sessions,
    tx,
  };
}

describe('UsersService', () => {
  it('creates an INVITED user and emails the invite', async () => {
    const { svc, prisma, invites } = setup();
    const out = await svc.create(
      { email: 'n@x.io', name: 'N', roleId: 'r', departmentId: null },
      admin,
    );
    expect(prisma.db.user.create.mock.calls[0][0].data.status).toBe('INVITED');
    expect(invites.send).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'new' }),
      'Admin',
    );
    expect(out.inviteSent).toBe(true);
  });

  it('rejects an unknown role with 400', async () => {
    const { svc, prisma } = setup();
    prisma.base.role.findUnique.mockResolvedValue(null);
    await expect(
      svc.create(
        { email: 'n@x.io', name: 'N', roleId: 'r', departmentId: null },
        admin,
      ),
    ).rejects.toMatchObject({ status: 400, errorCode: 'INVALID_REFERENCE' });
  });

  it('disabling revokes all sessions', async () => {
    const { svc, sessions, tx } = setup();
    await svc.disable('u1', admin);
    expect(tx.user.update).toHaveBeenCalledWith({
      where: { id: 'u1' },
      data: { status: 'DISABLED' },
    });
    expect(sessions.revokeAll).toHaveBeenCalledWith('u1');
  });

  it('refuses to disable the last admin, and keeps their sessions', async () => {
    const { svc, sessions } = setup(undefined, 0);
    await expect(svc.disable('u1', admin)).rejects.toMatchObject({
      status: 409,
      errorCode: 'LAST_ADMIN',
    });
    expect(sessions.revokeAll).not.toHaveBeenCalled();
  });

  it('refuses to disable yourself', async () => {
    const { svc } = setup();
    await expect(svc.disable('admin', admin)).rejects.toMatchObject({
      status: 400,
      errorCode: 'CANNOT_DISABLE_SELF',
    });
  });

  it('refuses to move the last admin to a weaker role', async () => {
    const { svc } = setup(undefined, 0);
    await expect(svc.update('u1', { roleId: 'weaker' })).rejects.toMatchObject({
      status: 409,
      errorCode: 'LAST_ADMIN',
    });
  });

  it('enables a user without credentials back to INVITED', async () => {
    const { svc, prisma } = setup({
      id: 'u1',
      status: 'DISABLED',
      passwordHash: null,
      googleSub: null,
    });
    await svc.enable('u1');
    expect(prisma.db.user.update.mock.calls[0][0].data.status).toBe('INVITED');
  });

  it('resend-invite only for INVITED users', async () => {
    const { svc } = setup();
    await expect(svc.resendInvite('u1', admin)).rejects.toMatchObject({
      status: 409,
      errorCode: 'INVITE_ALREADY_ACCEPTED',
    });
  });
});
