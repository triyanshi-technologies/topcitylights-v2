import { Injectable } from '@nestjs/common';
import { PasswordHasher, SessionService } from '@nestjs/authentication';
import { AuditService } from '../audit/audit.service.js';
import { AppError, ErrorCode } from '../common/errors.js';
import { UsersRepository } from '../users/users.repository.js';
import type { AuthUser } from './auth-user.js';

@Injectable()
export class CredentialsService {
  constructor(
    private readonly users: UsersRepository,
    private readonly hasher: PasswordHasher,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
  ) {}

  /**
   * The user, or null for a wrong email or password. The hash is always checked
   * (a dummy one when there is no account), so timing doesn't reveal registered emails.
   */
  async verify(email: string, password: string): Promise<AuthUser | null> {
    const found = await this.users.findCredentials(email);
    const valid = await this.hasher.verify(
      password,
      found?.passwordHash ?? undefined,
    );
    if (!valid || !found?.passwordHash) return null;
    if (this.hasher.needsRehash(found.passwordHash)) {
      await this.users.updatePasswordHash(
        found.user.id,
        await this.hasher.hash(password),
      );
    }
    return found.user;
  }

  /** Returns how many other sessions were ended. The caller's session (`keepSessionId`) stays. */
  async changePassword(
    userId: string,
    current: string,
    next: string,
    keepSessionId: string,
  ): Promise<number> {
    const hash = await this.users.findPasswordHash(userId);
    if (!hash)
      throw new AppError(
        400,
        ErrorCode.PASSWORD_NOT_SET,
        'This account has no password yet: use "Forgot password" to set one',
      );
    if (!(await this.hasher.verify(current, hash)))
      throw new AppError(
        400,
        ErrorCode.INVALID_CURRENT_PASSWORD,
        'Current password is incorrect',
      );
    await this.users.updatePasswordHash(userId, await this.hasher.hash(next));
    const others = (await this.sessions.list(userId)).filter(
      (s) => s.id !== keepSessionId,
    ).length;
    await this.sessions.revokeAll(userId, { except: keepSessionId });
    await this.audit.log({
      action: 'user.password_changed',
      entity: 'users',
      entityId: userId,
      meta: { revokedSessions: others },
    });
    return others;
  }
}
