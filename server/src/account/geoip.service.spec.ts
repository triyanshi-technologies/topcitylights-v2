import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GeoIpService, isPublicIp, normalizeIp } from './geoip.service.js';

const fresh = {
  ip: '8.8.8.8',
  status: 'RESOLVED',
  countryCode: 'US',
  region: 'CA',
  city: 'Mountain View',
  fetchedAt: new Date(),
};

function setup({ enabled = true, cached = null as object | null } = {}) {
  const prisma = {
    base: {
      ipLocation: {
        findUnique: vi.fn().mockResolvedValue(cached),
        upsert: vi.fn().mockResolvedValue({}),
      },
    },
  };
  const config = { get: vi.fn().mockReturnValue(enabled) };
  return { prisma, svc: new GeoIpService(prisma as any, config as any) };
}
const fetchMock = vi.fn();

describe('normalizeIp / isPublicIp', () => {
  it('unwraps IPv4-mapped IPv6 and rejects junk', () => {
    expect(normalizeIp('::ffff:8.8.8.8')).toBe('8.8.8.8');
    expect(normalizeIp('2001:4860:4860::8888')).toBe('2001:4860:4860::8888');
    expect(normalizeIp('not-an-ip')).toBeNull();
  });

  it.each([
    '127.0.0.1',
    '10.1.2.3',
    '172.16.5.4',
    '192.168.0.5',
    '100.64.0.1',
    '169.254.1.1',
    '::1',
    'fe80::1',
    'fd00::1',
  ])('private: %s', (ip) => expect(isPublicIp(ip)).toBe(false));

  it.each(['8.8.8.8', '1.1.1.1', '2001:4860:4860::8888'])('public: %s', (ip) =>
    expect(isPublicIp(ip)).toBe(true),
  );
});

describe('GeoIpService.locate', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('private, missing and IPv4-mapped loopback IPs: UNKNOWN without a call', async () => {
    const { svc } = setup();
    for (const ip of ['192.168.1.10', '::ffff:127.0.0.1', null, undefined])
      expect((await svc.locate(ip)).status).toBe('UNKNOWN');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('disabled: UNKNOWN without a call', async () => {
    const { svc } = setup({ enabled: false });
    expect((await svc.locate('8.8.8.8')).status).toBe('UNKNOWN');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('a fresh cache entry is used without a call', async () => {
    const { svc } = setup({ cached: fresh });
    expect(await svc.locate('8.8.8.8')).toEqual({
      status: 'RESOLVED',
      countryCode: 'US',
      region: 'CA',
      city: 'Mountain View',
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('200: resolved and cached; asks for city and subdivision', async () => {
    const { svc, prisma } = setup({
      cached: { ...fresh, fetchedAt: new Date(Date.now() - 25 * 3600_000) },
    });
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          ip: '8.8.8.8',
          country: 'US',
          subdivision: 'CA',
          city: 'Mountain View',
        }),
      ),
    );
    expect(await svc.locate('8.8.8.8')).toEqual({
      status: 'RESOLVED',
      countryCode: 'US',
      region: 'CA',
      city: 'Mountain View',
    });
    expect(fetchMock.mock.calls[0]![0]).toBe(
      'https://api.country.is/8.8.8.8?fields=city,subdivision',
    );
    expect(prisma.base.ipLocation.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ where: { ip: '8.8.8.8' } }),
    );
  });

  it('404: UNKNOWN and cached', async () => {
    const { svc, prisma } = setup();
    fetchMock.mockResolvedValue(
      new Response('{"error":{"code":404}}', { status: 404 }),
    );
    expect((await svc.locate('8.8.8.8')).status).toBe('UNKNOWN');
    expect(prisma.base.ipLocation.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({ status: 'UNKNOWN' }),
      }),
    );
  });

  it('timeout or 5xx: UNKNOWN and NOT cached', async () => {
    const { svc, prisma } = setup();
    fetchMock.mockRejectedValueOnce(
      new DOMException('The operation timed out.', 'TimeoutError'),
    );
    fetchMock.mockResolvedValueOnce(new Response('oops', { status: 503 }));
    expect((await svc.locate('8.8.8.8')).status).toBe('UNKNOWN');
    expect((await svc.locate('8.8.8.8')).status).toBe('UNKNOWN');
    expect(prisma.base.ipLocation.upsert).not.toHaveBeenCalled();
  });

  it('a database error is swallowed: UNKNOWN', async () => {
    const { svc, prisma } = setup();
    prisma.base.ipLocation.findUnique.mockRejectedValue(new Error('db down'));
    expect((await svc.locate('8.8.8.8')).status).toBe('UNKNOWN');
  });
});
