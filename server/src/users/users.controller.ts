import { ApiCookieAuth } from '@nestjs/swagger';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth-user.js';
import { RequirePermission } from '../rbac/permission.policy.js';
import {
  createUserSchema,
  updateUserSchema,
  UsersService,
} from './users.service.js';

const id = z.uuid();

@ApiCookieAuth()
@Controller('users')
@RequirePermission('user.manage')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  list() {
    return this.users.list();
  }

  @Post()
  create(
    @Body({ schema: createUserSchema }) body: z.infer<typeof createUserSchema>,
    @CurrentUser() by: AuthUser,
  ) {
    return this.users.create(body, by);
  }

  @Patch(':id')
  update(
    @Param('id', { schema: id }) userId: string,
    @Body({ schema: updateUserSchema }) body: z.infer<typeof updateUserSchema>,
  ) {
    return this.users.update(userId, body);
  }

  @Post(':id/disable')
  @HttpCode(200)
  disable(
    @Param('id', { schema: id }) userId: string,
    @CurrentUser() by: AuthUser,
  ) {
    return this.users.disable(userId, by);
  }

  @Post(':id/enable')
  @HttpCode(200)
  enable(@Param('id', { schema: id }) userId: string) {
    return this.users.enable(userId);
  }

  @Post(':id/resend-invite')
  @HttpCode(200)
  resendInvite(
    @Param('id', { schema: id }) userId: string,
    @CurrentUser() by: AuthUser,
  ) {
    return this.users.resendInvite(userId, by);
  }
}
