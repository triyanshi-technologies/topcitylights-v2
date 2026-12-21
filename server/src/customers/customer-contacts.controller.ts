import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { ApiCookieAuth } from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth-user.js';
import { RequirePermission } from '../rbac/permission.policy.js';
import { idParam } from './customer.schemas.js';
import {
  contactSchema,
  contactUpdateSchema,
  CustomerContactsService,
} from './customer-contacts.service.js';
import type {
  ContactInput,
  ContactUpdate,
} from './customer-contacts.service.js';

@ApiCookieAuth()
@Controller('customers/:id/contacts')
export class CustomerContactsController {
  constructor(private readonly contacts: CustomerContactsService) {}

  @Get()
  @RequirePermission('customer.read')
  list(
    @Param('id', { schema: idParam }) id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.contacts.list(user, id);
  }

  @Post()
  @RequirePermission('customer.update')
  add(
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: contactSchema }) body: ContactInput,
    @CurrentUser() user: AuthUser,
  ) {
    return this.contacts.add(user, id, body);
  }

  @Patch(':contactId')
  @RequirePermission('customer.update')
  update(
    @Param('id', { schema: idParam }) id: string,
    @Param('contactId', { schema: idParam }) contactId: string,
    @Body({ schema: contactUpdateSchema }) body: ContactUpdate,
    @CurrentUser() user: AuthUser,
  ) {
    return this.contacts.update(user, id, contactId, body);
  }

  @Delete(':contactId')
  @RequirePermission('customer.update')
  remove(
    @Param('id', { schema: idParam }) id: string,
    @Param('contactId', { schema: idParam }) contactId: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.contacts.remove(user, id, contactId);
  }
}
