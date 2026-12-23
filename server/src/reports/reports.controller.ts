import { CurrentUser } from '@nestjs/authentication';
import { Controller, Get, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation } from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth-user.js';
import { RequirePermission } from '../rbac/permission.policy.js';
import { reportQuerySchema } from './report-period.js';
import type { ReportQuery } from './report-period.js';
import { ReportsService } from './reports.service.js';

@ApiCookieAuth()
@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get('summary')
  @RequirePermission('customer.read')
  @ApiOperation({ summary: 'Customers, follow-ups, team and products over a period, within the data scope' })
  summary(@Query({ schema: reportQuerySchema }) q: ReportQuery, @CurrentUser() user: AuthUser) {
    return this.reports.summary(user, q);
  }
}
