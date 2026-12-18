import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { AccountController } from './account.controller.js';
import { DevicesService } from './devices.service.js';
import { GeoIpService } from './geoip.service.js';
import { LoginHistoryJob } from './login-history.job.js';
import { LoginHistoryListener } from './login-history.listener.js';
import { LoginHistoryService } from './login-history.service.js';
import { ProfileService } from './profile.service.js';
import { UserActivityController } from './user-activity.controller.js';

@Module({
  imports: [AuditModule],
  controllers: [AccountController, UserActivityController],
  providers: [
    GeoIpService,
    LoginHistoryService,
    LoginHistoryListener,
    LoginHistoryJob,
    ProfileService,
    DevicesService,
  ],
  exports: [LoginHistoryService],
})
export class AccountModule {}
