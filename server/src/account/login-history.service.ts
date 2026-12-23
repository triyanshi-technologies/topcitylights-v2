import { Injectable, Logger } from '@nestjs/common';
import { z } from 'zod';
import { Page } from '../common/api-response.js';
import { pageNumber, skipRows } from '../common/paging.js';
import { RequestContext } from '../common/request-context.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { GeoIpService, normalizeIp } from './geoip.service.js';
import { locationView } from './location.js';
import { parseUserAgent } from './user-agent.js';

export interface LoginRecord {
  userId: string;
  success: boolean;
  /** password, invite, oidc:google, totp, recovery-code */
  method: string;
  mfaPending?: boolean;
  failureReason?: 'wrong_password' | 'disabled' | 'mfa_failed' | 'mfa_locked';
}

export const loginListQuerySchema = z.object({
  cursor: z
    .string()
    .regex(/^\d{1,19}$/)
    .optional(),
  page: pageNumber,
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

const select = {
  id: true,
  at: true,
  success: true,
  method: true,
  mfaPending: true,
  failureReason: true,
  ip: true,
  browser: true,
  os: true,
  deviceType: true,
  locationStatus: true,
  countryCode: true,
  region: true,
  city: true,
} as const;
type Row = {
  id: bigint;
  locationStatus: 'PENDING' | 'RESOLVED' | 'UNKNOWN';
  countryCode: string | null;
  region: string | null;
  city: string | null;
} & Record<string, unknown>;

const view = ({
  id,
  locationStatus,
  countryCode,
  region,
  city,
  ...rest
}: Row) => ({
  id: String(id),
  ...rest,
  location: locationView({ status: locationStatus, countryCode, region, city }),
});
export type LoginView = ReturnType<typeof view>;

@Injectable()
export class LoginHistoryService {
  private readonly logger = new Logger(LoginHistoryService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly geo: GeoIpService,
  ) {}

  /** Writes the row with this request's IP and device; the location follows in the background. Never throws. */
  async record(r: LoginRecord): Promise<void> {
    try {
      const meta = RequestContext.get();
      const ip = meta?.ip ? normalizeIp(meta.ip) : null;
      const row = await this.prisma.base.loginEvent.create({
        data: {
          ...r,
          mfaPending: r.mfaPending ?? false,
          ip,
          userAgent: meta?.userAgent ?? null,
          ...parseUserAgent(meta?.userAgent),
        },
        select: { id: true },
      });
      void this.fillLocation(row.id, ip);
    } catch (err) {
      this.logger.error(`login history write failed for user ${r.userId}`, err);
    }
  }

  /** Wrong password or disabled account: recorded on that account; unknown emails are not recorded. */
  async recordFailedPassword(email: string): Promise<void> {
    try {
      const user = await this.prisma.base.user.findUnique({
        where: { email },
        select: { id: true, status: true },
      });
      if (!user) return;
      await this.record({
        userId: user.id,
        success: false,
        method: 'password',
        failureReason:
          user.status === 'DISABLED' ? 'disabled' : 'wrong_password',
      });
    } catch (err) {
      this.logger.error('login history write failed for a failed sign-in', err);
    }
  }

  /** Newest first, cursor = the last id of the previous page. */
  async list(userId: string, q: z.infer<typeof loginListQuerySchema>) {
    const where = { userId, ...(q.cursor ? { id: { lt: BigInt(q.cursor) } } : {}) };
    const [rows, total] = await Promise.all([
      this.prisma.base.loginEvent.findMany({
        where,
        orderBy: { id: 'desc' },
        skip: skipRows(q),
        take: q.limit + 1,
        select,
      }),
      q.page ? this.prisma.base.loginEvent.count({ where }) : undefined,
    ]);
    const items = rows.slice(0, q.limit).map((r) => view(r as Row));
    return new Page(items, rows.length > q.limit ? items.at(-1)!.id : null, total);
  }

  /** The previous completed sign-in: the second-newest successful, non-pending row (the newest is this one). */
  async lastLogin(userId: string) {
    const rows = await this.prisma.base.loginEvent.findMany({
      where: { userId, success: true, mfaPending: false },
      orderBy: { id: 'desc' },
      take: 2,
      select,
    });
    return rows[1] ? view(rows[1] as Row) : null;
  }

  private async fillLocation(id: bigint, ip: string | null) {
    const loc = await this.geo.locate(ip);
    await this.prisma.base.loginEvent
      .update({
        where: { id },
        data: {
          locationStatus: loc.status,
          countryCode: loc.countryCode,
          region: loc.region,
          city: loc.city,
        },
      })
      .catch((err) =>
        this.logger.warn(
          `login location update failed: ${(err as Error).message}`,
        ),
      );
  }
}
