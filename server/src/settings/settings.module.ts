import { Module } from '@nestjs/common';
import { CompanySettingsService } from './company-settings.service.js';
import { LookupsController } from './lookups.controller.js';
import { LookupsService } from './lookups.service.js';
import { SettingsController } from './settings.controller.js';

@Module({
  controllers: [SettingsController, LookupsController],
  providers: [CompanySettingsService, LookupsService],
})
export class SettingsModule {}
