import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service.js';

export const AUDIT_RETAIN_MONTHS = 12;

/**
 * Keeps audit_log at one year: creates upcoming monthly partitions and drops
 * those older than AUDIT_RETAIN_MONTHS (see audit_maintain() in the init migration).
 * Known limit: runs on every instance; harmless (idempotent DDL), add @nestjs/locks if it ever contends.
 */
@Injectable()
export class AuditRetentionJob implements OnApplicationBootstrap {
  private readonly logger = new Logger(AuditRetentionJob.name);

  constructor(private readonly prisma: PrismaService) {}

  onApplicationBootstrap() {
    void this.run();
  }

  @Cron('0 3 * * *')
  async run() {
    try {
      await this.prisma.base.$executeRaw`SELECT audit_maintain(${AUDIT_RETAIN_MONTHS}::int)`;
    } catch (err) {
      this.logger.error('audit_maintain failed', err);
    }
  }
}
