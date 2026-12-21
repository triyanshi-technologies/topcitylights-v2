import { Body, Controller, Delete, Get, Param, Put } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { ApiCookieAuth } from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth-user.js';
import { idParam } from '../customers/customer.schemas.js';
import { RequirePermission } from '../rbac/permission.policy.js';
import { CustomerProductsService } from './customer-products.service.js';
import { customerProductSchema, type CustomerProductInput } from './product.schemas.js';

@ApiCookieAuth()
@Controller('customers/:id/products')
export class CustomerProductsController {
  constructor(private readonly links: CustomerProductsService) {}

  @Get()
  @RequirePermission('customer.read')
  list(@Param('id', { schema: idParam }) id: string, @CurrentUser() user: AuthUser) {
    return this.links.list(user, id);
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
