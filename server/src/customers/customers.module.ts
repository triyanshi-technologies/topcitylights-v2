import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { CustomerActionsController } from './customer-actions.controller.js';
import { CustomerCodeController } from './customer-code.controller.js';
import { CustomerCodeService } from './customer-code.service.js';
import { CustomerContactsController } from './customer-contacts.controller.js';
import { CustomerContactsService } from './customer-contacts.service.js';
import { CustomerPurgeJob } from './customer-purge.job.js';
import { CustomerStateService } from './customer-state.service.js';
import { CustomerTimelineController } from './customer-timeline.controller.js';
import { CustomerTimelineService } from './customer-timeline.service.js';
import { CustomersController } from './customers.controller.js';
import { CustomersService } from './customers.service.js';

@Module({
  imports: [AuditModule],
  controllers: [
    CustomerCodeController,
    CustomerActionsController,
    CustomersController,
    CustomerContactsController,
    CustomerTimelineController,
  ],
  providers: [
    CustomerCodeService,
    CustomersService,
    CustomerStateService,
    CustomerPurgeJob,
    CustomerContactsService,
    CustomerTimelineService,
  ],
})
export class CustomersModule {}
