import { ApiCookieAuth, ApiFoundResponse } from '@nestjs/swagger';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Logger,
  Param,
  Post,
  Query,
  Redirect,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  OidcService,
  PasswordResetService,
  Public,
  SignInService,
} from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { ThrottlerGuard } from '@nestjs/throttler';
import { z } from 'zod';
import { LoginHistoryService } from '../account/login-history.service.js';
import { AuditService } from '../audit/audit.service.js';
import { RawResponse } from '../common/api-response.js';
import { AppError, ErrorCode } from '../common/errors.js';
import type { Env } from '../config/env.js';
import { UsersRepository } from '../users/users.repository.js';
import { CredentialsService } from './credentials.service.js';
import { InvitesService } from './invites.service.js';
import {
  acceptInviteSchema,
  forgotSchema,
  loginSchema,
  mfaVerifySchema,
  resetSchema,
} from './schemas.js';

@Controller('auth')
/** Rate-limited per IP and per email (ThrottlerModule config in AppModule). */
@UseGuards(ThrottlerGuard)
export class AuthController {
  private readonly logger = new Logger(AuthController.name);

  constructor(
    private readonly credentials: CredentialsService,
    private readonly signInService: SignInService,
    private readonly resets: PasswordResetService,
    private readonly invites: InvitesService,
    private readonly users: UsersRepository,
    private readonly audit: AuditService,
    private readonly oidc: OidcService,
    private readonly config: ConfigService<Env, true>,
    private readonly loginHistory: LoginHistoryService,
  ) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  async login(
    @Body({ schema: loginSchema }) body: z.infer<typeof loginSchema>,
  ) {
    const user = await this.credentials.verify(body.email, body.password);
    if (!user) {
      await this.audit.log({
        action: 'auth.login_failed',
        actorId: null,
        meta: { email: body.email },
      });
      await this.loginHistory.recordFailedPassword(body.email);
      throw new AppError(
        401,
        ErrorCode.INVALID_CREDENTIALS,
        'Invalid email or password',
      );
    }
    const { session } = await this.signInService.signIn(user.id, {
      method: 'password',
    });
    await this.users.markLogin(user.id);
    return { mfaRequired: session.mfa === 'pending' };
  }

  @ApiCookieAuth()
  @Post('logout')
  @HttpCode(200)
  @Can.Anyone()
  async logout() {
    if (!(await this.signInService.signOut()))
      throw new UnauthorizedException();
  }

  /** Second step of a sign-in for users with an authenticator. The pending session cookie identifies them. */
  @Public()
  @Post('mfa/verify')
  @HttpCode(200)
  async verifyMfa(
    @Body({ schema: mfaVerifySchema }) body: z.infer<typeof mfaVerifySchema>,
  ) {
    if (!(await this.signInService.completeMfa(body)))
      throw new AppError(
        401,
        ErrorCode.INVALID_MFA_CODE,
        'Invalid or expired code',
      );
    return { mfaVerified: true };
  }

  /** Always 202, at once: the answer doesn't reveal whether the email has an account. */
  @Public()
  @Post('password/forgot')
  @HttpCode(202)
  forgot(@Body({ schema: forgotSchema }) body: z.infer<typeof forgotSchema>) {
    this.resets.request(body.email);
    return {
      message:
        'If an account exists for this email, a reset link is on its way.',
    };
  }

  @Public()
  @Post('password/reset')
  @HttpCode(200)
  async reset(
    @Body({ schema: resetSchema }) body: z.infer<typeof resetSchema>,
  ) {
    const result = await this.resets.reset(body.token, body.password);
    if (!result)
      throw new AppError(
        400,
        ErrorCode.INVALID_TOKEN,
        'Invalid or expired reset link',
      );
    return { passwordReset: true };
  }

  /** Sets the first password from an invite link, then signs the user in. */
  @Public()
  @Post('invite/accept')
  @HttpCode(200)
  async acceptInvite(
    @Body({ schema: acceptInviteSchema })
    body: z.infer<typeof acceptInviteSchema>,
  ) {
    const userId = await this.invites.accept(body.token, body.password);
    await this.signInService.signIn(userId, { method: 'invite' });
    await this.users.markLogin(userId);
    return { signedIn: true };
  }

  /** Starts Google sign-in. 404 when Google isn't configured. */
  @Public()
  @ApiFoundResponse({
    description:
      'Redirect to Google. 404 when Google sign-in is not configured.',
  })
  @Get('oidc/:provider')
  @Redirect()
  @RawResponse()
  startOidc(
    @Param('provider') provider: string,
    @Query('redirectTo') redirectTo?: string,
  ) {
    this.requireGoogle(provider);
    return this.oidc.start(provider, { redirectTo });
  }

  @Public()
  @ApiFoundResponse({
    description:
      'Redirect to the web app: the path given at start, or /login?error=google.',
  })
  @Get('oidc/:provider/callback')
  @Redirect()
  @RawResponse()
  async finishOidc(
    @Param('provider') provider: string,
    @Query() query: Record<string, unknown>,
  ) {
    this.requireGoogle(provider);
    const web = this.config.get('WEB_ORIGIN', { infer: true });
    try {
      const { url } = await this.oidc.finish(provider, query);
      // Paths are the web app's, which lives on another origin than this API.
      return { url: url.startsWith('/') ? web + url : url };
    } catch (err) {
      this.logger.warn(`Google sign-in refused: ${(err as Error).message}`);
      return { url: `${web}/login?error=google` };
    }
  }

  private requireGoogle(provider: string) {
    if (
      provider !== 'google' ||
      !this.config.get('GOOGLE_CLIENT_ID', { infer: true })
    )
      throw new AppError(
        404,
        ErrorCode.NOT_FOUND,
        'Sign-in provider not available',
      );
  }
}
