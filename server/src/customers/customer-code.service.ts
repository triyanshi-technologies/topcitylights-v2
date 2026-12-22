import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { AuditService } from '../audit/audit.service.js';
import { AppError, ErrorCode } from '../common/errors.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { customerCodeSchema, formatCode } from './customer-code.js';

const SERIES = 'customer';

@Injectable()
export class CustomerCodeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async get() {
    const format = await this.prisma.base.numberSeries.findUniqueOrThrow({
      where: { id: SERIES },
      select: { prefix: true, suffix: true, minDigits: true },
    });
    const nextNumber = await this.nextNumber();
    return { ...format, nextNumber, preview: formatCode(format, nextNumber) };
  }

  /** Format changes apply to customers created afterwards. The number only moves up, so codes stay unique. */
  async update(input: z.infer<typeof customerCodeSchema>) {
    const { nextNumber, ...format } = input;
    if (nextNumber !== undefined) {
      const current = await this.nextNumber();
      if (nextNumber < current)
        throw new AppError(
          400,
          ErrorCode.NEXT_NUMBER_TOO_LOW,
          `The next number must be at least ${current}`,
        );
      if (nextNumber > current) {
        // greatest(): inserts since the check above can't be pushed back into reuse.
        // Known limit: not atomic with a concurrent nextval(); the window is one round trip on an admin action.
        await this.prisma.base.$queryRaw`
          SELECT setval('customer_code_seq',
            greatest(${nextNumber}::bigint,
                     (SELECT CASE WHEN is_called THEN last_value + 1 ELSE last_value END FROM customer_code_seq)),
            false)::text`;
        // A sequence has no trigger: log the change ourselves.
        await this.audit.log({
          action: 'settings.customer_code.next_number_changed',
          entity: 'number_series',
          entityId: SERIES,
          meta: { from: current, to: nextNumber },
        });
      }
    }
    if (Object.keys(format).length)
      await this.prisma.db.numberSeries.update({
        where: { id: SERIES },
        data: format,
      });
    return this.get();
  }

  /** What the next insert gets: last_value + 1, or last_value before the first nextval(). */
  private async nextNumber(): Promise<number> {
    const [seq] = await this.prisma.base.$queryRaw<
      { last_value: bigint; is_called: boolean }[]
    >`
      SELECT last_value, is_called FROM customer_code_seq`;
    return Number(seq!.is_called ? seq!.last_value + 1n : seq!.last_value);
  }
}
