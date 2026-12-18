import { describe, expect, it, vi } from 'vitest';
import type { OidcProfile } from '@nestjs/authentication';
import { GoogleResolver } from './google.resolver.js';

const profile = (over: Partial<OidcProfile> = {}): OidcProfile => ({
  provider: 'google',
  subject: 'g-123',
  email: 'Ana@TopCity.com',
  emailVerified: true,
  claims: {},
  ...over,
});

function setup({
  bySub = null as object | null,
  byEmail = null as object | null,
} = {}) {
  const prisma = {
    base: {
      user: {
        findUnique: vi.fn().mockResolvedValue(bySub),
        findFirst: vi.fn().mockResolvedValue(byEmail),
        update: vi.fn(),
      },
      invite: { deleteMany: vi.fn() },
    },
    db: { user: { update: vi.fn() } },
  } as any;
  const registry = { registerHandler: vi.fn() } as any;
  const config = { get: vi.fn().mockReturnValue('client-id') } as any;
  const audit = { log: vi.fn() } as any;
  return {
    resolver: new GoogleResolver(registry, config, prisma, audit),
    prisma,
    registry,
  };
}

describe('GoogleResolver', () => {
  it('registers itself only when Google is configured', () => {
    expect(setup().registry.registerHandler).toHaveBeenCalledWith(
      'oidc',
      expect.anything(),
    );
  });

  it('signs in a user already linked by Google subject', async () => {
    const { resolver } = setup({ bySub: { id: 'u1', status: 'ACTIVE' } });
    expect(await resolver.resolveUser(profile())).toEqual({ id: 'u1' });
  });

  it('refuses a linked but disabled user', async () => {
    const { resolver } = setup({ bySub: { id: 'u1', status: 'DISABLED' } });
    expect(await resolver.resolveUser(profile())).toBeNull();
  });

  it('refuses an email nobody invited (no public signup)', async () => {
    const { resolver } = setup();
    expect(await resolver.resolveUser(profile())).toBeNull();
  });

  it('refuses an unverified email', async () => {
    const { resolver, prisma } = setup({
      byEmail: { id: 'u1', status: 'INVITED' },
    });
    expect(
      await resolver.resolveUser(profile({ emailVerified: false })),
    ).toBeNull();
    expect(prisma.base.user.findFirst).not.toHaveBeenCalled();
  });

  it('links an invited user by lowercased email, activates them and burns their invites', async () => {
    const { resolver, prisma } = setup({
      byEmail: { id: 'u1', status: 'INVITED' },
    });
    expect(await resolver.resolveUser(profile())).toEqual({ id: 'u1' });
    expect(prisma.base.user.findFirst.mock.calls[0][0].where.email).toBe(
      'ana@topcity.com',
    );
    expect(prisma.db.user.update).toHaveBeenCalledWith({
      where: { id: 'u1' },
      data: { googleSub: 'g-123', status: 'ACTIVE' },
    });
    expect(prisma.base.invite.deleteMany).toHaveBeenCalledWith({
      where: { userId: 'u1' },
    });
  });

  it('ignores other providers', async () => {
    const { resolver } = setup({ bySub: { id: 'u1', status: 'ACTIVE' } });
    expect(
      await resolver.resolveUser(profile({ provider: 'github' })),
    ).toBeNull();
  });
});
