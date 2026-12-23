import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service.js';

/**
 * Daily: 12-month retention, stuck PENDING locations, stale IP cache.
 * Also at start: on Vercel an idle instance is not awake at 03:00, so the cron alone may never run.
 */
@Injectable()
export class LoginHistoryJob implements OnApplicationBootstrap {
  private readonly logger = new Logger(LoginHistoryJob.name);

  constructor(private readonly prisma: PrismaService) {}

  onApplicationBootstrap() {
    void this.run();
  }

  @Cron('0 3 * * *')
  async run() {
    try {
      await this.prisma.base
        .$executeRaw`DELETE FROM login_events WHERE at < now() - interval '12 months'`;
      await this.prisma.base.$executeRaw`
        UPDATE login_events SET location_status = 'UNKNOWN'::"LocationStatus"
        WHERE location_status = 'PENDING'::"LocationStatus" AND at < now() - interval '1 hour'`;
      await this.prisma.base
        .$executeRaw`DELETE FROM ip_locations WHERE fetched_at < now() - interval '7 days'`;
    } catch (err) {
      this.logger.error('login history maintenance failed', err);
    }
  }
}
