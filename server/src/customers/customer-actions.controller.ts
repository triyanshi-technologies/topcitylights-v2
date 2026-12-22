import { ApiCookieAuth } from '@nestjs/swagger';
import {
  Body,
  Controller,
  Delete,
  HttpCode,
  Param,
  Post,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth-user.js';
import { RequirePermission } from '../rbac/permission.policy.js';
import { idParam } from './customer.schemas.js';
import {
  bulkSchema,
  CustomerStateService,
  transferSchema,
  type BulkInput,
} from './customer-state.service.js';

@ApiCookieAuth()
@Controller('customers')
export class CustomerActionsController {
  constructor(private readonly state: CustomerStateService) {}

  /** Each action checks its own permission (403); the route only needs a customer user. */
  @Post('bulk')
  @HttpCode(200)
  @RequirePermission('customer.read')
  bulk(
    @Body({ schema: bulkSchema }) body: BulkInput,
    @CurrentUser() user: AuthUser,
  ) {
    return this.state.bulk(user, body);
  }

  @Post(':id/transfer')
  @HttpCode(200)
  @RequirePermission('customer.transfer')
  async transfer(
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: transferSchema }) body: z.infer<typeof transferSchema>,
    @CurrentUser() user: AuthUser,
  ) {
    await this.state.one(user, 'transfer', id, body.ownerId);
  }

  /** Deletes the customer for good, with its contacts, timeline and product links. */
  @Delete(':id')
  @RequirePermission('customer.delete')
  async remove(
    @Param('id', { schema: idParam }) id: string,
    @CurrentUser() user: AuthUser,
  ) {
    await this.state.one(user, 'delete', id);
  }
}
