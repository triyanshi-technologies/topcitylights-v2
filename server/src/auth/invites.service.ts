import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PasswordHasher } from '@nestjs/authentication';
import { createHash, randomBytes } from 'node:crypto';
import { AuditService } from '../audit/audit.service.js';
import { AppError, ErrorCode } from '../common/errors.js';
import { RequestContext } from '../common/request-context.js';
import type { Env } from '../config/env.js';
import { SystemMail } from '../mail/system-mail.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

export const INVITE_TTL_MS = 72 * 3600 * 1000;
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

@Injectable()
export class InvitesService {
  private readonly logger = new Logger(InvitesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly hasher: PasswordHasher,
    private readonly mail: SystemMail,
    private readonly audit: AuditService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  /**
   * Replaces the user's pending invite with a new one and emails it.
   * Returns false when the mail could not be sent (the admin can resend).
   */
  async send(
    user: { id: string; email: string; name: string },
    invitedBy?: string,
  ): Promise<boolean> {
    const token = randomBytes(32).toString('base64url');
    const inviteId = sha256(token);
    const expiresAt = new Date(Date.now() + INVITE_TTL_MS);
    await this.prisma.base.$transaction([
      this.prisma.base.invite.deleteMany({ where: { userId: user.id } }),
      this.prisma.base.invite.create({
        data: { id: inviteId, userId: user.id, expiresAt },
      }),
    ]);
    const url = `${this.config.get('WEB_ORIGIN', { infer: true })}/accept-invite?token=${token}`;
    try {
      await this.mail.invite(user, url, expiresAt, inviteId, invitedBy);
    } catch (err) {
      this.logger.error(`invite mail to user ${user.id} failed`, err);
      return false;
    }
    await this.audit.log({
      action: 'user.invite_sent',
      entity: 'users',
      entityId: user.id,
    });
    return true;
  }

  /** Burns the token (single use), sets the first password and activates the user. Returns the user id. */
  async accept(token: string, password: string): Promise<string> {
    const rows = await this.prisma.base.$queryRaw<
      { user_id: string; expires_at: Date }[]
    >`
      DELETE FROM invites WHERE id = ${sha256(token)} RETURNING user_id::text, expires_at`;
    const invite = rows[0];
    if (!invite || invite.expires_at.getTime() <= Date.now())
      throw new AppError(
        400,
        ErrorCode.INVALID_TOKEN,
        'Invalid or expired invite link',
      );

    RequestContext.setActor(invite.user_id); // nobody is signed in: the change is the invited user's
    const passwordHash = await this.hasher.hash(password);
    const { count } = await this.prisma.db.user.updateMany({
      where: { id: invite.user_id, status: 'INVITED' },
      data: { passwordHash, status: 'ACTIVE' },
    });
    if (count === 0)
      throw new AppError(
        400,
        ErrorCode.INVALID_TOKEN,
        'Invalid or expired invite link',
      );
    await this.audit.log({
      action: 'auth.invite_accepted',
      entity: 'users',
      entityId: invite.user_id,
    });
    return invite.user_id;
  }
}
