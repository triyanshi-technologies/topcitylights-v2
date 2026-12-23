import { describe, expect, it, vi } from 'vitest';
import { RequestContext } from '../common/request-context.js';
import { AuditService, decodeCursor, encodeCursor } from './audit.service.js';
import { toAuditEvent } from './auth-events.listener.js';

function service(user: { id: string } | null = null) {
  const create = vi.fn().mockResolvedValue({});
  const findMany = vi.fn();
  const count = vi.fn().mockResolvedValue(7);
  const prisma = { base: { auditLog: { create, findMany, count } } } as any;
  return { svc: new AuditService(prisma, { user } as any), create, findMany, count };
}

describe('AuditService.log', () => {
  it('records the signed-in user and the request metadata', async () => {
    const { svc, create } = service({ id: 'u1' });
    await RequestContext.run({ requestId: 'r1', ip: '10.0.0.1', userAgent: 'ua' }, () => svc.log({ action: 'x.y' }));
    expect(create.mock.calls[0][0].data).toMatchObject({ actorType: 'USER', actorId: 'u1', action: 'x.y', ip: '10.0.0.1', requestId: 'r1' });
  });

  it('is SYSTEM without a user, and drops an invalid ip', async () => {
    const { svc, create } = service();
    await RequestContext.run({ requestId: 'r', ip: 'nope' }, () => svc.log({ action: 'job.ran' }));
    expect(create.mock.calls[0][0].data).toMatchObject({ actorType: 'SYSTEM', actorId: null, ip: undefined });
  });

  it('null actorId forces SYSTEM even when signed in', async () => {
    const { svc, create } = service({ id: 'u1' });
    await svc.log({ action: 'a', actorId: null });
    expect(create.mock.calls[0][0].data.actorType).toBe('SYSTEM');
  });
});

describe('AuditService.list', () => {
  it('returns a cursor only when there is another page', async () => {
    const { svc, findMany } = service();
    const at = new Date('2026-12-01T00:00:00Z');
    findMany.mockResolvedValue([
      { id: 3n, createdAt: at },
      { id: 2n, createdAt: at },
      { id: 1n, createdAt: at },
    ]);
    const page = await svc.list({ limit: 2 });
    expect(page.items.map((i: { id: string }) => i.id)).toEqual(['3', '2']);
    expect(decodeCursor(page.nextCursor!)).toEqual({ createdAt: at, id: 2n });
  });

  it('skips and counts for a page number only', async () => {
    const { svc, findMany, count } = service();
    findMany.mockResolvedValue([]);
    expect((await svc.list({ limit: 2, page: 3 })).total).toBe(7);
    expect(findMany.mock.calls[0][0]).toMatchObject({ skip: 4, take: 3 });
    await svc.list({ limit: 2 });
    expect(count).toHaveBeenCalledTimes(1);
  });
});

describe('cursor', () => {
  it('round-trips and rejects garbage', () => {
    const at = new Date();
    expect(decodeCursor(encodeCursor(at, 42n))).toEqual({ createdAt: at, id: 42n });
    expect(decodeCursor('garbage')).toBeNull();
  });
});

describe('toAuditEvent', () => {
  it('maps sign-in and ignores noise', () => {
    expect(toAuditEvent({ type: 'sign-in', userId: 'u', method: 'password' })).toMatchObject({ action: 'auth.login', actorId: 'u' });
    expect(toAuditEvent({ type: 'session-touch-failed', userId: 'u', sessionId: 's', error: null })).toBeNull();
  });
});
