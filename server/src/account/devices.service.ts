import { Injectable } from '@nestjs/common';
import { SessionService, type SessionRecord } from '@nestjs/authentication';
import { AuditService } from '../audit/audit.service.js';
import { AppError, ErrorCode } from '../common/errors.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { normalizeIp } from './geoip.service.js';
import { locationView } from './location.js';
import { parseUserAgent } from './user-agent.js';

type By = 'self' | 'admin';
const meta = (s: SessionRecord) =>
  (s.metadata ?? {}) as { ip?: string; userAgent?: string };
const ipOf = (s: SessionRecord) => {
  const ip = meta(s).ip;
  return ip ? normalizeIp(ip) : null;
};

/** "Your devices": the user's live sessions, described for people. */
@Injectable()
export class DevicesService {
  constructor(
    private readonly sessions: SessionService,
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(userId: string, currentId?: string) {
    const sessions = await this.sessions.list(userId);
    const ips = [
      ...new Set(sessions.map(ipOf).filter((ip): ip is string => !!ip)),
    ];
    const known = ips.length
      ? await this.prisma.base.ipLocation.findMany({
          where: { ip: { in: ips } },
        })
      : [];
    const byIp = new Map(known.map((l) => [l.ip, l]));
    return sessions
      .map((s) => {
        const ip = ipOf(s);
        const loc = ip ? byIp.get(ip) : undefined;
        return {
          id: s.id,
          createdAt: s.createdAt,
          lastActiveAt: s.lastActiveAt,
          ip,
          ...parseUserAgent(meta(s).userAgent),
          location: locationView(
            loc
              ? {
                  status: loc.status,
                  countryCode: loc.countryCode,
                  region: loc.region,
                  city: loc.city,
                }
              : null,
          ),
          current: s.id === currentId,
        };
      })
      .sort(
        (a, b) =>
          Number(b.current) - Number(a.current) ||
          b.lastActiveAt.getTime() - a.lastActiveAt.getTime(),
      );
  }

  /** `revoke()` refuses an id of another user, so a URL id needs no separate ownership check. */
  async revoke(userId: string, sessionId: string, by: By): Promise<void> {
    if (!(await this.sessions.revoke(sessionId, { userId })))
      throw new AppError(404, ErrorCode.SESSION_NOT_FOUND, 'Session not found');
    await this.audit.log({
      action: 'session.revoked',
      entity: 'users',
      entityId: userId,
      meta: { sessionId, by, count: 1 },
    });
  }

  /** Every session of the user except `except`; returns how many ended. */
  async revokeAll(userId: string, by: By, except?: string): Promise<number> {
    const count = (await this.sessions.list(userId)).filter(
      (s) => s.id !== except,
    ).length;
    await this.sessions.revokeAll(userId, except ? { except } : {});
    await this.audit.log({
      action: 'session.revoked',
      entity: 'users',
      entityId: userId,
      meta: { by, all: true, count },
    });
    return count;
  }
}
