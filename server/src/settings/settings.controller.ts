import { Body, Controller, Get, Patch } from '@nestjs/common';
import { Public } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { ApiCookieAuth } from '@nestjs/swagger';
import { z } from 'zod';
import { RequirePermission } from '../rbac/permission.policy.js';
import {
  CompanySettingsService,
  companySettingsSchema,
} from './company-settings.service.js';

@Controller('settings')
export class SettingsController {
  constructor(private readonly settings: CompanySettingsService) {}

  /** Public: the login page shows the CRM name and logo. */
  @Public()
  @Get('branding')
  branding() {
    return this.settings.branding();
  }

  @ApiCookieAuth()
  @Get()
  @Can.Anyone()
  get() {
    return this.settings.get();
  }

  @ApiCookieAuth()
  @Patch()
  @RequirePermission('settings.manage')
  update(
    @Body({ schema: companySettingsSchema })
    body: z.infer<typeof companySettingsSchema>,
  ) {
    return this.settings.update(body);
  }
}
