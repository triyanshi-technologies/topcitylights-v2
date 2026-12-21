import {
  Body,
  Controller,
  Delete,
  HttpCode,
  Param,
  Post,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { ApiCookieAuth } from '@nestjs/swagger';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth-user.js';
import { RequirePermission } from '../rbac/permission.policy.js';
import { idParam } from './customer.schemas.js';
import {
  bulkSchema,
  CustomerStateService,
  transferSchema,
} from './customer-state.service.js';
import type { BulkInput } from './customer-state.service.js';
import { CustomersService } from './customers.service.js';

@ApiCookieAuth()
@Controller('customers')
export class CustomerActionsController {
  constructor(
    private readonly state: CustomerStateService,
    private readonly customers: CustomersService,
  ) {}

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
  @RequirePermission('customer.transfer_pool')
  async transfer(
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: transferSchema }) body: z.infer<typeof transferSchema>,
    @CurrentUser() user: AuthUser,
  ) {
    await this.state.one(user, 'transfer', id, body.ownerId);
  }

  @Post(':id/release')
  @HttpCode(200)
  @RequirePermission('customer.transfer_pool')
  async release(
    @Param('id', { schema: idParam }) id: string,
    @CurrentUser() user: AuthUser,
  ) {
    await this.state.one(user, 'release', id);
  }

  /** Returns the customer, now the caller's. */
  @Post(':id/claim')
  @HttpCode(200)
  @RequirePermission('customer.update')
  async claim(
    @Param('id', { schema: idParam }) id: string,
    @CurrentUser() user: AuthUser,
  ) {
    await this.state.claim(user, id);
    return this.customers.get(user, id);
  }

  /** To the Recycle Box. */
  @Delete(':id')
  @RequirePermission('customer.delete')
  async recycle(
    @Param('id', { schema: idParam }) id: string,
    @CurrentUser() user: AuthUser,
  ) {
    await this.state.one(user, 'recycle', id);
  }

  @Post(':id/restore')
  @HttpCode(200)
  @RequirePermission('customer.delete')
  async restore(
    @Param('id', { schema: idParam }) id: string,
    @CurrentUser() user: AuthUser,
  ) {
    await this.state.one(user, 'restore', id);
  }

  @Delete(':id/permanent')
  @RequirePermission('customer.delete')
  async destroy(
    @Param('id', { schema: idParam }) id: string,
    @CurrentUser() user: AuthUser,
  ) {
    await this.state.destroy(user, id);
  }
}
