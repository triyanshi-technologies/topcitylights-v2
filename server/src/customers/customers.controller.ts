import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { ApiCookieAuth } from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth-user.js';
import { RequirePermission } from '../rbac/permission.policy.js';
import {
  customerCreateSchema,
  customerFilterSchema,
  customerListSchema,
  customerUpdateSchema,
  idParam,
} from './customer.schemas.js';
import type {
  CustomerCreate,
  CustomerFilter,
  CustomerListQuery,
  CustomerUpdate,
} from './customer.schemas.js';
import { CustomersService } from './customers.service.js';

@ApiCookieAuth()
@Controller('customers')
export class CustomersController {
  constructor(private readonly customers: CustomersService) {}

  @Get()
  @RequirePermission('customer.read')
  list(
    @Query({ schema: customerListSchema }) q: CustomerListQuery,
    @CurrentUser() user: AuthUser,
  ) {
    return this.customers.list(user, q);
  }

  /** Declared before ':id', so "count" is never read as an id. */
  @Get('count')
  @RequirePermission('customer.read')
  count(
    @Query({ schema: customerFilterSchema }) f: CustomerFilter,
    @CurrentUser() user: AuthUser,
  ) {
    return this.customers.count(user, f);
  }

  @Post()
  @RequirePermission('customer.create')
  create(
    @Body({ schema: customerCreateSchema }) body: CustomerCreate,
    @CurrentUser() user: AuthUser,
  ) {
    return this.customers.create(user, body);
  }

  @Get(':id')
  @RequirePermission('customer.read')
  get(
    @Param('id', { schema: idParam }) id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.customers.get(user, id);
  }

  @Patch(':id')
  @RequirePermission('customer.update')
  update(
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: customerUpdateSchema }) body: CustomerUpdate,
    @CurrentUser() user: AuthUser,
  ) {
    return this.customers.update(user, id, body);
  }

  @Put(':id/star')
  @RequirePermission('customer.read')
  star(
    @Param('id', { schema: idParam }) id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.customers.star(user, id, true);
  }

  @Delete(':id/star')
  @RequirePermission('customer.read')
  unstar(
    @Param('id', { schema: idParam }) id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.customers.star(user, id, false);
  }
}
