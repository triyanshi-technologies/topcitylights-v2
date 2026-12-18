import { ApiCookieAuth } from '@nestjs/swagger';
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import { z } from 'zod';
import { RequirePermission } from './permission.policy.js';
import { PERMISSION_GROUPS } from './permissions.js';
import {
  cloneSchema,
  roleSchema,
  roleUpdateSchema,
  RolesService,
} from './roles.service.js';

const id = z.uuid();

@ApiCookieAuth()
@Controller()
export class RolesController {
  constructor(private readonly roles: RolesService) {}

  /** The permission catalogue, grouped, for the role editor. */
  @Get('permissions')
  @Can.Anyone()
  permissions() {
    return PERMISSION_GROUPS;
  }

  @Get('roles')
  @RequirePermission('role.manage', 'user.manage')
  list() {
    return this.roles.list();
  }

  @Post('roles')
  @RequirePermission('role.manage')
  create(@Body({ schema: roleSchema }) body: z.infer<typeof roleSchema>) {
    return this.roles.create(body);
  }

  @Patch('roles/:id')
  @RequirePermission('role.manage')
  update(
    @Param('id', { schema: id }) roleId: string,
    @Body({ schema: roleUpdateSchema }) body: z.infer<typeof roleUpdateSchema>,
  ) {
    return this.roles.update(roleId, body);
  }

  @Delete('roles/:id')
  @RequirePermission('role.manage')
  remove(@Param('id', { schema: id }) roleId: string) {
    return this.roles.remove(roleId);
  }

  @Post('roles/:id/clone')
  @RequirePermission('role.manage')
  clone(
    @Param('id', { schema: id }) roleId: string,
    @Body({ schema: cloneSchema }) body: z.infer<typeof cloneSchema>,
  ) {
    return this.roles.clone(roleId, body.name);
  }
}
