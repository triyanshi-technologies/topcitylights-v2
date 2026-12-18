import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Query,
} from '@nestjs/common';
import {
  CurrentSession,
  CurrentUser,
  SignInService,
  type SessionRecord,
} from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { ApiCookieAuth } from '@nestjs/swagger';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth-user.js';
import { DevicesService } from './devices.service.js';
import {
  loginListQuerySchema,
  LoginHistoryService,
} from './login-history.service.js';
import { profileUpdateSchema, ProfileService } from './profile.service.js';

const sessionId = z.string().regex(/^[\w-]{16,128}$/);

/** The signed-in user's own account: profile, login history, devices. */
@ApiCookieAuth()
@Controller('me')
@Can.Anyone()
export class AccountController {
  constructor(
    private readonly profile: ProfileService,
    private readonly history: LoginHistoryService,
    private readonly devices: DevicesService,
    private readonly signIn: SignInService,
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

  @Get('sessions')
  sessions(
    @CurrentUser() user: AuthUser,
    @CurrentSession() session: SessionRecord,
  ) {
    return this.devices.list(user.id, session.id);
  }

  /** Signing out the current session also clears this browser's cookie. */
  @Delete('sessions/:id')
  async revokeSession(
    @CurrentUser() user: AuthUser,
    @CurrentSession() session: SessionRecord,
    @Param('id', { schema: sessionId }) id: string,
  ) {
    if (id === session.id) {
      await this.signIn.signOut(); // also emits sign-out, logged as auth.logout
      return { revoked: 1 };
    }
    await this.devices.revoke(user.id, id, 'self');
    return { revoked: 1 };
  }

  /** Signs out every other device; this one stays signed in. */
  @Delete('sessions')
  async revokeOtherSessions(
    @CurrentUser() user: AuthUser,
    @CurrentSession() session: SessionRecord,
  ) {
    return {
      revoked: await this.devices.revokeAll(user.id, 'self', session.id),
    };
  }
}
