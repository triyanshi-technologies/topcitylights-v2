import { ApiCookieAuth } from '@nestjs/swagger';
import {
  Body,
  Controller,
  Delete,
  HttpCode,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  CurrentSession,
  CurrentUser,
  MfaAlreadyEnrolledError,
  MfaService,
  SignInService,
  type SessionRecord,
} from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { RateLimitGuard } from '../common/rate-limit.guard.js';
import { z } from 'zod';
import { AppError, ErrorCode } from '../common/errors.js';
import type { AuthUser } from './auth-user.js';
import { CredentialsService } from './credentials.service.js';
import { changePasswordSchema, mfaCodeSchema } from './schemas.js';

/** The signed-in user's own account. Every route is open to any signed-in user. */
@ApiCookieAuth()
@Controller('me')
@Can.Anyone()
export class MeController {
  constructor(
    private readonly mfa: MfaService,
    private readonly signInService: SignInService,
    private readonly credentials: CredentialsService,
  ) {}

  /** Rate-limited like sign-in: the current password is being guessed otherwise. */
  @Post('password')
  @HttpCode(200)
  @UseGuards(RateLimitGuard)
  async changePassword(
    @CurrentUser() user: AuthUser,
    @CurrentSession() session: SessionRecord,
    @Body({ schema: changePasswordSchema })
    body: z.infer<typeof changePasswordSchema>,
  ) {
    const signedOutOtherSessions = await this.credentials.changePassword(
      user.id,
      body.currentPassword,
      body.newPassword,
      session.id,
    );
    return { passwordChanged: true, signedOutOtherSessions };
  }

  /** Step 1: a secret and an otpauth:// URI for the authenticator app (show it as a QR code). */
  @Post('mfa/enroll')
  async enrollMfa(@CurrentUser() user: AuthUser) {
    try {
      return await this.mfa.enroll(user.id, user.email);
    } catch (err) {
      if (err instanceof MfaAlreadyEnrolledError)
        throw new AppError(
          409,
          ErrorCode.MFA_ALREADY_ENABLED,
          'Two-factor authentication is already on',
        );
      throw err;
    }
  }

  /** Step 2: a code from the app proves it works. Returns one-time recovery codes, shown once. */
  @Post('mfa/confirm')
  @HttpCode(200)
  async confirmMfa(
    @CurrentUser() user: AuthUser,
    @Body({ schema: mfaCodeSchema }) body: z.infer<typeof mfaCodeSchema>,
  ) {
    if (!(await this.signInService.confirmMfa(user.id, body.code)))
      throw new AppError(
        400,
        ErrorCode.INVALID_MFA_CODE,
        'Invalid or expired code',
      );
    return { recoveryCodes: await this.mfa.generateRecoveryCodes(user.id) };
  }

  /** Turning it off needs a current code, so a stolen session alone can't remove the second factor. */
  @Delete('mfa')
  async disableMfa(
    @CurrentUser() user: AuthUser,
    @Body({ schema: mfaCodeSchema }) body: z.infer<typeof mfaCodeSchema>,
  ) {
    if (!(await this.mfa.verifyTotp(user.id, body.code)))
      throw new AppError(
        400,
        ErrorCode.INVALID_MFA_CODE,
        'Invalid or expired code',
      );
    await this.mfa.disable(user.id);
  }
}
