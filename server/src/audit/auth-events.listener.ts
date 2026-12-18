import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { AuthenticationEvents, type AuthenticationEvent } from '@nestjs/authentication';
import type { Subscription } from 'rxjs';
import type { AppEvent } from './audit.service.js';
import { AuditService } from './audit.service.js';

/** Maps a sign-in library event to an audit entry; `null` for events not worth keeping. */
export function toAuditEvent(e: AuthenticationEvent): AppEvent | null {
  switch (e.type) {
    case 'sign-in':
      return { action: 'auth.login', actorId: e.userId, entity: 'users', entityId: e.userId, meta: { method: e.method ?? null, mfa: e.mfa ?? null } };
    case 'sign-out':
      return { action: e.everywhere ? 'auth.logout.everywhere' : 'auth.logout', actorId: e.userId, entity: 'users', entityId: e.userId };
    case 'password-reset-requested':
      return { action: 'auth.password_reset.requested', actorId: e.userId ?? null, meta: { email: e.email } };
    case 'password-reset':
      return { action: 'auth.password_reset', actorId: e.userId, entity: 'users', entityId: e.userId };
    case 'mfa-enabled':
      return { action: 'auth.mfa.enabled', actorId: e.userId, entity: 'users', entityId: e.userId };
    case 'mfa-disabled':
      return { action: 'auth.mfa.disabled', actorId: e.userId, entity: 'users', entityId: e.userId };
    case 'mfa-failed':
      return { action: 'auth.mfa.failed', actorId: e.userId, entity: 'users', entityId: e.userId, meta: { failures: e.failures, locked: e.locked } };
    case 'recovery-codes-generated':
      return { action: 'auth.mfa.recovery_codes_generated', actorId: e.userId, entity: 'users', entityId: e.userId };
    case 'refresh-token-reused':
      return { action: 'auth.token_reused', actorId: e.userId, entity: 'users', entityId: e.userId };
    default:
      return null;
  }
}

@Injectable()
export class AuthEventsListener implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AuthEventsListener.name);
  private subscription?: Subscription;

  constructor(
    private readonly events: AuthenticationEvents,
    private readonly audit: AuditService,
  ) {}

  onModuleInit() {
    this.subscription = this.events.events$.subscribe((e) => {
      const entry = toAuditEvent(e);
      if (entry) this.audit.log(entry).catch((err) => this.logger.error(`audit write failed for ${e.type}`, err));
    });
  }

  onModuleDestroy() {
    this.subscription?.unsubscribe();
  }
}
