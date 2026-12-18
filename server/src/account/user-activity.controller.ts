import { Controller, Delete, Get, Param, Query } from '@nestjs/common';
import { ApiCookieAuth } from '@nestjs/swagger';
import { z } from 'zod';
import { AppError, ErrorCode } from '../common/errors.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RequirePermission } from '../rbac/permission.policy.js';
import { DevicesService } from './devices.service.js';
import {
  loginListQuerySchema,
  LoginHistoryService,
} from './login-history.service.js';

const id = z.uuid();
const sessionId = z.string().regex(/^[\w-]{16,128}$/);

/** Admins: any user's login history and devices, and remote sign-out. */
@ApiCookieAuth()
@Controller('users')
@RequirePermission('user.manage')
export class UserActivityController {
  constructor(
    private readonly devices: DevicesService,
    private readonly history: LoginHistoryService,
    private readonly prisma: PrismaService,
  ) {}

  @Get(':id/logins')
  async logins(
    @Param('id', { schema: id }) userId: string,
    @Query({ schema: loginListQuerySchema })
    query: z.infer<typeof loginListQuerySchema>,
  ) {
    await this.exists(userId);
    return this.history.list(userId, query);
  }

  @Get(':id/sessions')
  async sessions(@Param('id', { schema: id }) userId: string) {
    await this.exists(userId);
    return this.devices.list(userId);
  }

  @Delete(':id/sessions/:sessionId')
  async revoke(
    @Param('id', { schema: id }) userId: string,
    @Param('sessionId', { schema: sessionId }) sid: string,
  ) {
    await this.exists(userId);
    await this.devices.revoke(userId, sid, 'admin');
    return { revoked: 1 };
  }

  @Delete(':id/sessions')
  async revokeAll(@Param('id', { schema: id }) userId: string) {
    await this.exists(userId);
    return { revoked: await this.devices.revokeAll(userId, 'admin') };
  }

  private async exists(userId: string) {
    if (
      !(await this.prisma.base.user.findUnique({
        where: { id: userId },
        select: { id: true },
      }))
    )
      throw new AppError(404, ErrorCode.USER_NOT_FOUND, 'User not found');
  }
}
