import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { GeoIpService } from './geoip.service.js';
import { LoginHistoryJob } from './login-history.job.js';
import { LoginHistoryListener } from './login-history.listener.js';
import { LoginHistoryService } from './login-history.service.js';

@Module({
  imports: [AuditModule],
  providers: [
    GeoIpService,
    LoginHistoryService,
    LoginHistoryListener,
    LoginHistoryJob,
  ],
  exports: [LoginHistoryService],
})
export class AccountModule {}
