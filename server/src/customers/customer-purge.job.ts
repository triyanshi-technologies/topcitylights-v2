import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service.js';

const BATCH = 1000;

/** Daily: customers in the Recycle Box longer than the retention are deleted for good. */
@Injectable()
export class CustomerPurgeJob {
  private readonly logger = new Logger(CustomerPurgeJob.name);

  constructor(private readonly prisma: PrismaService) {}

  /** Returns how many customers were deleted. The plain client: the audit trigger records SYSTEM. */
  @Cron('30 3 * * *')
  async run(): Promise<number> {
    let total = 0;
    try {
      for (;;) {
        const n = await this.prisma.base.$executeRaw`
          DELETE FROM customers WHERE id IN (
            SELECT id FROM customers
             WHERE status = 'RECYCLED'::"CustomerStatus"
               AND status_changed_at < now() - make_interval(days =>
                     (SELECT recycle_retention_days FROM company_settings WHERE id = 1))
             LIMIT ${BATCH})`;
        total += n;
        if (n < BATCH) break;
      }
    } catch (err) {
      this.logger.error('customer purge failed', err);
    }
    return total;
  }
}
