import { Body, Controller, Get, Patch, Query } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { ApiCookieAuth } from '@nestjs/swagger';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth-user.js';
import {
  loginListQuerySchema,
  LoginHistoryService,
} from './login-history.service.js';
import { profileUpdateSchema, ProfileService } from './profile.service.js';

/** The signed-in user's own account: profile, login history, devices. */
@ApiCookieAuth()
@Controller('me')
@Can.Anyone()
export class AccountController {
  constructor(
    private readonly profile: ProfileService,
    private readonly history: LoginHistoryService,
  ) {}

  @Get()
  me(@CurrentUser() user: AuthUser) {
    return this.profile.me(user);
  }

  @Patch()
  update(
    @CurrentUser() user: AuthUser,
    @Body({ schema: profileUpdateSchema })
    body: z.infer<typeof profileUpdateSchema>,
  ) {
    return this.profile.update(user, body);
  }

  @Get('logins')
  logins(
    @CurrentUser() user: AuthUser,
    @Query({ schema: loginListQuerySchema })
    query: z.infer<typeof loginListQuerySchema>,
  ) {
    return this.history.list(user.id, query);
  }
}
