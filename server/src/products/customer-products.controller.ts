import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { ApiCookieAuth } from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth-user.js';
import { idParam } from '../customers/customer.schemas.js';
import { RequirePermission } from '../rbac/permission.policy.js';
import { CustomerProductsService } from './customer-products.service.js';
import {
  customerProductSchema,
  customerProductsAddSchema,
  customerProductsQuerySchema,
  type CustomerProductInput,
  type CustomerProductsAdd,
  type CustomerProductsQuery,
} from './product.schemas.js';

@ApiCookieAuth()
@Controller('customers/:id/products')
export class CustomerProductsController {
  constructor(private readonly links: CustomerProductsService) {}

  @Get()
  @RequirePermission('customer.read')
  list(
    @Param('id', { schema: idParam }) id: string,
    @Query({ schema: customerProductsQuerySchema }) q: CustomerProductsQuery,
    @CurrentUser() user: AuthUser,
  ) {
    return this.links.list(user, id, q);
  }

  /** Adds several products in one go; ones the customer already has are skipped. Answers { added, skipped }. */
  @Post()
  @HttpCode(200)
  @RequirePermission('customer.update')
  addMany(
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: customerProductsAddSchema }) body: CustomerProductsAdd,
    @CurrentUser() user: AuthUser,
  ) {
    return this.links.addMany(user, id, body);
  }

  @Put(':productId')
  @RequirePermission('customer.update')
  set(
    @Param('id', { schema: idParam }) id: string,
    @Param('productId', { schema: idParam }) productId: string,
    @Body({ schema: customerProductSchema }) body: CustomerProductInput,
    @CurrentUser() user: AuthUser,
  ) {
    return this.links.set(user, id, productId, body);
  }

  @Delete(':productId')
  @RequirePermission('customer.update')
  remove(
    @Param('id', { schema: idParam }) id: string,
    @Param('productId', { schema: idParam }) productId: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.links.remove(user, id, productId);
  }
}
