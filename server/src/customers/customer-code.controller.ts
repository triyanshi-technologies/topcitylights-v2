import { Body, Controller, Get, Patch } from '@nestjs/common';
import { ApiCookieAuth } from '@nestjs/swagger';
import { z } from 'zod';
import { RequirePermission } from '../rbac/permission.policy.js';
import { customerCodeSchema } from './customer-code.js';
import { CustomerCodeService } from './customer-code.service.js';

@ApiCookieAuth()
@Controller('settings/customer-code')
@RequirePermission('settings.manage')
export class CustomerCodeController {
  constructor(private readonly codes: CustomerCodeService) {}

  @Get()
  get() {
    return this.codes.get();
  }

  @Patch()
  update(
    @Body({ schema: customerCodeSchema })
    body: z.infer<typeof customerCodeSchema>,
  ) {
    return this.codes.update(body);
  }
}
