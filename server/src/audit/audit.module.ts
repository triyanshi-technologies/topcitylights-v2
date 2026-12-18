import { Module } from '@nestjs/common';
import { AuditController } from './audit.controller.js';
import { AuditRetentionJob } from './audit-retention.job.js';
import { AuditService } from './audit.service.js';
import { AuthEventsListener } from './auth-events.listener.js';

@Module({
  controllers: [AuditController],
  providers: [AuditService, AuthEventsListener, AuditRetentionJob],
  exports: [AuditService],
})
export class AuditModule {}
