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
  return new CredentialsService(users, hasher);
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
