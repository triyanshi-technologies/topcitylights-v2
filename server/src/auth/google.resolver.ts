import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  AuthenticationRegistry,
  OidcAccountResolver,
  type OidcProfile,
} from '@nestjs/authentication';
import { AuditService } from '../audit/audit.service.js';
import { RequestContext } from '../common/request-context.js';
import type { Env } from '../config/env.js';
import { PrismaService } from '../prisma/prisma.service.js';

/**
 * Google sign-in for accounts an admin already created (no public signup).
 * First sign-in links the Google account by verified email; later ones match by Google subject.
 * Admins type the email when inviting, so linking by a verified email cannot pre-hijack an account.
 */
@Injectable()
export class GoogleResolver extends OidcAccountResolver {
  constructor(
    registry: AuthenticationRegistry,
    config: ConfigService<Env, true>,
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {
    super();
    // The `oidc` option and its handler must come together: both only when Google is configured.
    if (config.get('GOOGLE_CLIENT_ID', { infer: true }))
      registry.registerHandler('oidc', this);
  }

  async resolveUser(profile: OidcProfile): Promise<{ id: string } | null> {
    if (profile.provider !== 'google') return null;

    const linked = await this.prisma.base.user.findUnique({
      where: { googleSub: profile.subject },
      select: { id: true, status: true },
    });
    if (linked) {
      if (linked.status !== 'ACTIVE') return null;
      await this.markLogin(linked.id);
      return { id: linked.id };
    }

    if (!profile.emailVerified || !profile.email) return null;
    const user = await this.prisma.base.user.findFirst({
      where: {
        email: profile.email.trim().toLowerCase(),
        googleSub: null,
        status: { in: ['INVITED', 'ACTIVE'] },
      },
      select: { id: true, status: true },
    });
    if (!user) return null;

    RequestContext.setActor(user.id);
    await this.prisma.db.user.update({
      where: { id: user.id },
      data: { googleSub: profile.subject, status: 'ACTIVE' },
    });
    if (user.status === 'INVITED')
      await this.prisma.base.invite.deleteMany({ where: { userId: user.id } });
    await this.audit.log({
      action: 'auth.google_linked',
      actorId: user.id,
      entity: 'users',
      entityId: user.id,
    });
    await this.markLogin(user.id);
    return { id: user.id };
  }

  private markLogin(id: string) {
    return this.prisma.base.user.update({
      where: { id },
      data: { lastLoginAt: new Date() },
    });
  }
}
