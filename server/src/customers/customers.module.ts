import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { CustomerActionsController } from './customer-actions.controller.js';
import { CustomerCodeController } from './customer-code.controller.js';
import { CustomerCodeService } from './customer-code.service.js';
import { CustomerPurgeJob } from './customer-purge.job.js';
import { CustomerStateService } from './customer-state.service.js';
import { CustomersController } from './customers.controller.js';
import { CustomersService } from './customers.service.js';

@Module({
  imports: [AuditModule],
  controllers: [
    CustomerCodeController,
    CustomerActionsController,
    CustomersController,
  ],
  providers: [
    CustomerCodeService,
    CustomersService,
    CustomerStateService,
    CustomerPurgeJob,
  ],
})
export class CustomersModule {}
