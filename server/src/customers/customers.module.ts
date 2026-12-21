import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { CustomerCodeController } from './customer-code.controller.js';
import { CustomerCodeService } from './customer-code.service.js';

@Module({
  imports: [AuditModule],
  controllers: [CustomerCodeController],
  providers: [CustomerCodeService],
})
export class CustomersModule {}
