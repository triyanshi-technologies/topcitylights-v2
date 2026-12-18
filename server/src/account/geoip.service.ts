import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { BlockList, isIP } from 'node:net';
import type { Env } from '../config/env.js';
import { PrismaService } from '../prisma/prisma.service.js';

export const GEOIP_URL = 'https://api.country.is';
const CACHE_MS = 24 * 3600_000;
const TIMEOUT_MS = 3_000;

export interface GeoResult {
  status: 'RESOLVED' | 'UNKNOWN';
  countryCode: string | null;
  region: string | null;
  city: string | null;
}
export const UNKNOWN_LOCATION: GeoResult = {
  status: 'UNKNOWN',
  countryCode: null,
  region: null,
  city: null,
};

const notPublic = new BlockList();
for (const [net, bits] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['224.0.0.0', 3],
] as const)
  notPublic.addSubnet(net, bits, 'ipv4');
for (const [net, bits] of [
  ['::', 127],
  ['fc00::', 7],
  ['fe80::', 10],
  ['ff00::', 8],
] as const)
  notPublic.addSubnet(net, bits, 'ipv6');

/** A valid IP, with IPv4-mapped IPv6 (`::ffff:1.2.3.4`, as Node reports IPv4 clients) unwrapped; else null. */
export function normalizeIp(ip: string): string | null {
  const v4 = ip.startsWith('::ffff:') ? ip.slice(7) : null;
  if (v4 && isIP(v4) === 4) return v4;
  return isIP(ip) ? ip : null;
}

export function isPublicIp(ip: string): boolean {
  const v = isIP(ip);
  return v !== 0 && !notPublic.check(ip, v === 4 ? 'ipv4' : 'ipv6');
}

/**
 * IP → country/region/city via api.country.is, cached 24 h in ip_locations. Never throws: a
 * failure is a warning and an UNKNOWN location. Sends the user's IP to that third-party service
 * (accepted in the Phase 2 spec).
 */
@Injectable()
export class GeoIpService {
  private readonly logger = new Logger(GeoIpService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  async locate(rawIp: string | null | undefined): Promise<GeoResult> {
    try {
      const ip = rawIp ? normalizeIp(rawIp) : null;
      if (
        !ip ||
        !isPublicIp(ip) ||
        !this.config.get('GEOIP_ENABLED', { infer: true })
      )
        return UNKNOWN_LOCATION;

      const cached = await this.prisma.base.ipLocation.findUnique({
        where: { ip },
      });
      if (cached && cached.fetchedAt.getTime() > Date.now() - CACHE_MS) {
        return {
          status: cached.status === 'RESOLVED' ? 'RESOLVED' : 'UNKNOWN',
          countryCode: cached.countryCode,
          region: cached.region,
          city: cached.city,
        };
      }
      const found = await this.fetchFromApi(ip);
      if (!found) return UNKNOWN_LOCATION;
      const row = { ...found, fetchedAt: new Date() };
      await this.prisma.base.ipLocation.upsert({
        where: { ip },
        create: { ip, ...row },
        update: row,
      });
      return found;
    } catch (err) {
      this.logger.warn(`IP location lookup failed: ${(err as Error).message}`);
      return UNKNOWN_LOCATION;
    }
  }

  /** The answer to cache (found, or 404 = UNKNOWN), or null when the service couldn't answer. */
  async fetchFromApi(ip: string): Promise<GeoResult | null> {
    let res: Response;
    try {
      res = await fetch(
        `${GEOIP_URL}/${encodeURIComponent(ip)}?fields=city,subdivision`,
        { signal: AbortSignal.timeout(TIMEOUT_MS) },
      );
    } catch (err) {
      this.logger.warn(`api.country.is unreachable (${(err as Error).name})`);
      return null;
    }
    if (res.status === 404) return UNKNOWN_LOCATION;
    if (!res.ok) {
      this.logger.warn(`api.country.is answered ${res.status}`);
      return null;
    }
    const body = (await res.json()) as {
      country?: string | null;
      subdivision?: string | null;
      city?: string | null;
    };
    return {
      status: 'RESOLVED',
      countryCode: body.country ?? null,
      region: body.subdivision ?? null,
      city: body.city ?? null,
    };
  }
}
