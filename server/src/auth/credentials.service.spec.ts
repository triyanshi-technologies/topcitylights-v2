import { describe, expect, it, vi } from 'vitest';
import { PasswordHasher } from '@nestjs/authentication';
import { CredentialsService } from './credentials.service.js';

const hasher = new PasswordHasher({ logN: 10 }); // fast hashes for tests
const user = { id: 'u1' } as any;

async function setup(found: { passwordHash: string | null } | null) {
  const users = {
    findCredentials: vi.fn().mockResolvedValue(found && { user, ...found }),
    updatePasswordHash: vi.fn(),
  } as any;
  return new CredentialsService(users, hasher, {} as any, {} as any);
}

describe('CredentialsService.verify', () => {
  it('returns the user for the right password', async () => {
    const svc = await setup({
      passwordHash: await hasher.hash('correct horse'),
    });
    expect(await svc.verify('a@b.c', 'correct horse')).toBe(user);
  });

  it('returns null for a wrong password, an unknown email, and a Google-only account alike', async () => {
    expect(
      await (
        await setup({ passwordHash: await hasher.hash('correct horse') })
      ).verify('a@b.c', 'wrong'),
    ).toBeNull();
    expect(
      await (await setup(null)).verify('nobody@b.c', 'whatever'),
    ).toBeNull();
    expect(
      await (await setup({ passwordHash: null })).verify('a@b.c', ''),
    ).toBeNull();
  });

  it('checks a hash even when the account does not exist (no timing oracle)', async () => {
    const spy = vi.spyOn(hasher, 'verify');
    await (await setup(null)).verify('nobody@b.c', 'whatever');
    expect(spy).toHaveBeenCalledWith('whatever', undefined);
  });
});

describe('changePassword', () => {
  function setup() {
    const users = {
      findPasswordHash: vi.fn(),
      updatePasswordHash: vi.fn(),
      findCredentials: vi.fn(),
    };
    const hasher = {
      verify: vi.fn(),
      hash: vi.fn().mockResolvedValue('new-hash'),
      needsRehash: vi.fn(),
    };
    const sessions = {
      list: vi
        .fn()
        .mockResolvedValue([{ id: 'keep' }, { id: 'a' }, { id: 'b' }]),
      revokeAll: vi.fn(),
    };
    const audit = { log: vi.fn() };
    return {
      users,
      hasher,
      sessions,
      audit,
      svc: new CredentialsService(
        users as any,
        hasher as any,
        sessions as any,
        audit as any,
      ),
    };
  }

  it('PASSWORD_NOT_SET when the account has no password (Google-only)', async () => {
    const { svc, users } = setup();
    users.findPasswordHash.mockResolvedValue(null);
    await expect(
      svc.changePassword('u', 'x', 'new-password', 'keep'),
    ).rejects.toMatchObject({ status: 400, errorCode: 'PASSWORD_NOT_SET' });
  });

  it('INVALID_CURRENT_PASSWORD on a wrong current password; nothing changes', async () => {
    const { svc, users, hasher, sessions } = setup();
    users.findPasswordHash.mockResolvedValue('old-hash');
    hasher.verify.mockResolvedValue(false);
    await expect(
      svc.changePassword('u', 'wrong', 'new-password', 'keep'),
    ).rejects.toMatchObject({
      status: 400,
      errorCode: 'INVALID_CURRENT_PASSWORD',
    });
    expect(users.updatePasswordHash).not.toHaveBeenCalled();
    expect(sessions.revokeAll).not.toHaveBeenCalled();
  });

  it('stores the new hash, ends every other session, logs it', async () => {
    const { svc, users, hasher, sessions, audit } = setup();
    users.findPasswordHash.mockResolvedValue('old-hash');
    hasher.verify.mockResolvedValue(true);
    expect(await svc.changePassword('u', 'right', 'new-password', 'keep')).toBe(
      2,
    );
    expect(users.updatePasswordHash).toHaveBeenCalledWith('u', 'new-hash');
    expect(sessions.revokeAll).toHaveBeenCalledWith('u', { except: 'keep' });
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'user.password_changed',
        meta: { revokedSessions: 2 },
      }),
    );
  });
});
