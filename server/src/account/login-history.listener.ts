import {
  Injectable,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import {
  AuthenticationEvents,
  type AuthenticationEvent,
} from '@nestjs/authentication';
import type { Subscription } from 'rxjs';
import {
  LoginHistoryService,
  type LoginRecord,
} from './login-history.service.js';

/** Sign-in steps the auth library reports; wrong passwords are recorded by AuthController. */
export function toLoginRecord(e: AuthenticationEvent): LoginRecord | null {
  switch (e.type) {
    case 'sign-in':
      return {
        userId: e.userId,
        success: true,
        method: e.method ?? 'unknown',
        mfaPending: e.mfa === 'pending',
      };
    case 'mfa-verified':
      return { userId: e.userId, success: true, method: e.method };
    case 'mfa-failed':
      return {
        userId: e.userId,
        success: false,
        method: e.method,
        failureReason: e.locked ? 'mfa_locked' : 'mfa_failed',
      };
    default:
      return null;
  }
}

@Injectable()
export class LoginHistoryListener implements OnModuleInit, OnModuleDestroy {
  private subscription?: Subscription;

  constructor(
    private readonly events: AuthenticationEvents,
    private readonly history: LoginHistoryService,
  ) {}

  onModuleInit() {
    // Runs inside the request (RequestContext has its IP and user-agent); record() never throws.
    this.subscription = this.events.events$.subscribe((e) => {
      const r = toLoginRecord(e);
      if (r) void this.history.record(r);
    });
  }

  onModuleDestroy() {
    this.subscription?.unsubscribe();
  }
}
