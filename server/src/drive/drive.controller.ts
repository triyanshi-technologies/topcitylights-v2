import { Controller, Delete, Get, Query, Redirect } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { ApiCookieAuth, ApiOperation } from '@nestjs/swagger';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth-user.js';
import { RawResponse } from '../common/api-response.js';
import { RequirePermission } from '../rbac/permission.policy.js';
import { DriveService } from './drive.service.js';

const callbackSchema = z.object({
  code: z.string().max(2048).optional(),
  state: z.string().max(256).optional(),
  error: z.string().max(256).optional(),
});

/** The company Google Drive that product images are stored in. 404 everywhere when Google is not configured. */
@ApiCookieAuth()
@Controller('settings/drive')
export class DriveController {
  constructor(private readonly drive: DriveService) {}

  @Get()
  @RequirePermission('settings.manage')
  status() {
    return this.drive.status();
  }

  @ApiOperation({ summary: "Google's consent URL. The web app navigates there; Google sends the browser back to /settings/drive/callback." })
  @Get('connect')
  @RequirePermission('settings.manage')
  connect(@CurrentUser() user: AuthUser) {
    return this.drive.connectUrl(user.id);
  }

  /** A top-level navigation from Google: the Lax session cookie is sent, and the signed state ties it to this admin. */
  @ApiOperation({ summary: 'Redirect to the web app: /settings/drive?connected=1, or ?error=state|denied|drive.' })
  @Get('callback')
  @Redirect()
  @RawResponse()
  @RequirePermission('settings.manage')
  async callback(@Query({ schema: callbackSchema }) q: z.infer<typeof callbackSchema>, @CurrentUser() user: AuthUser) {
    return { url: await this.drive.connect(user.id, q), statusCode: 302 };
  }

  @Delete()
  @RequirePermission('settings.manage')
  disconnect() {
    return this.drive.disconnect();
  }
}
