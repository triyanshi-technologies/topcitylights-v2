import { Injectable } from '@nestjs/common';
import {
  AuthenticationStorage,
  type EmailTokenPurpose,
  type EmailTokenRecord,
  type EmailTokenStore,
  type MfaStore,
  type OidcStateStore,
  type OidcTransaction,
  type SessionRecord,
  type SessionStore,
  type TotpRecord,
} from '@nestjs/authentication';
import type { PrismaClient } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** Pending reset links / Google logins kept at most; past it, the soonest to expire go first. */
export const MAX_PENDING = 10_000;

const opt = <T>(v: T | null): T | undefined => v ?? undefined;

/**
 * Postgres storage for @nestjs/authentication: sessions, password-reset tokens,
 * Google logins in progress, and TOTP. Each method follows the contract's
 * atomicity rule (single conditional write or DELETE ... RETURNING).
 * These tables are not audited row by row: sign-ins are logged as auth events.
 */
@Injectable()
export class PrismaAuthStore
  implements SessionStore, EmailTokenStore, OidcStateStore, MfaStore
{
  private readonly db: PrismaClient;
  /** Overridable in tests (the contract's maxPending cases). */
  maxPending = MAX_PENDING;

  constructor(prisma: PrismaService, storage: AuthenticationStorage) {
    this.db = prisma.base;
    storage.registerSource({
      sessions: this,
      emailTokens: this,
      oidcStates: this,
      mfa: this,
    });
  }

  // ---- sessions ---------------------------------------------------------

  async getSession(id: string): Promise<SessionRecord | undefined> {
    const s = await this.db.session.findUnique({ where: { id } });
    return s ? toSession(s) : undefined;
  }

  async createSession(r: SessionRecord): Promise<void> {
    await this.db.session.deleteMany({
      where: { expiresAt: { lte: r.createdAt } },
    });
    await this.db.session.create({
      data: {
        id: r.id,
        userId: r.userId,
        createdAt: r.createdAt,
        expiresAt: r.expiresAt,
        lastActiveAt: r.lastActiveAt,
        mfa: r.mfa,
        metadata: r.metadata as object | undefined,
      },
    });
  }

  async touchSession(id: string, lastActiveAt: Date): Promise<void> {
    await this.db.session.updateMany({
      where: { id, lastActiveAt: { lt: lastActiveAt } },
      data: { lastActiveAt },
    });
  }

  async deleteSession(id: string): Promise<boolean> {
    return (await this.db.session.deleteMany({ where: { id } })).count > 0;
  }

  async listUserSessions(userId: string): Promise<SessionRecord[]> {
    return (await this.db.session.findMany({ where: { userId } })).map(
      toSession,
    );
  }

  async deleteUserSessions(userId: string): Promise<void> {
    await this.db.session.deleteMany({ where: { userId } });
  }

  // ---- email tokens (password reset) ------------------------------------

  async saveEmailToken(r: EmailTokenRecord): Promise<void> {
    await this.db.emailToken.deleteMany({
      where: { expiresAt: { lte: r.createdAt } },
    });
    await this.db.emailToken.create({
      data: { ...r, fingerprint: r.fingerprint },
    });
    await this.db.$executeRaw`
      DELETE FROM email_tokens WHERE id IN (
        SELECT id FROM email_tokens ORDER BY expires_at
        LIMIT greatest((SELECT count(*) FROM email_tokens) - ${this.maxPending}, 0))`;
  }

  async consumeEmailToken(
    id: string,
    purpose: EmailTokenPurpose,
  ): Promise<EmailTokenRecord | undefined> {
    const rows = await this.db.$queryRaw<
      {
        id: string;
        purpose: string;
        user_id: string;
        email: string;
        fingerprint: string | null;
        created_at: Date;
        expires_at: Date;
      }[]
    >`DELETE FROM email_tokens WHERE id = ${id} AND purpose = ${purpose} RETURNING *`;
    const t = rows[0];
    if (!t) return undefined;
    return {
      id: t.id,
      purpose: t.purpose as EmailTokenPurpose,
      userId: t.user_id,
      email: t.email,
      fingerprint: opt(t.fingerprint),
      createdAt: t.created_at,
      expiresAt: t.expires_at,
    };
  }

  async deleteUserEmailTokens(
    userId: string,
    purpose: EmailTokenPurpose,
  ): Promise<void> {
    await this.db.emailToken.deleteMany({ where: { userId, purpose } });
  }

  // ---- Google logins in progress -----------------------------------------

  async saveOidcState(t: OidcTransaction): Promise<void> {
    await this.db.oidcState.deleteMany({
      where: { expiresAt: { lte: t.createdAt } },
    });
    await this.db.oidcState.create({
      data: {
        state: t.state,
        data: JSON.parse(JSON.stringify(t)),
        createdAt: t.createdAt,
        expiresAt: t.expiresAt,
      },
    });
    await this.db.$executeRaw`
      DELETE FROM oidc_states WHERE state IN (
        SELECT state FROM oidc_states ORDER BY expires_at
        LIMIT greatest((SELECT count(*) FROM oidc_states) - ${this.maxPending}, 0))`;
  }

  async consumeOidcState(state: string): Promise<OidcTransaction | undefined> {
    const rows = await this.db.$queryRaw<
      { data: OidcTransaction }[]
    >`DELETE FROM oidc_states WHERE state = ${state} RETURNING data`;
    const d = rows[0]?.data;
    return (
      d && {
        ...d,
        createdAt: new Date(d.createdAt),
        expiresAt: new Date(d.expiresAt),
      }
    );
  }

  // ---- TOTP ---------------------------------------------------------------

  async getTotp(userId: string): Promise<TotpRecord | undefined> {
    const t = await this.db.mfaTotp.findUnique({ where: { userId } });
    return t
      ? {
          secret: t.secret,
          confirmed: t.confirmed,
          pendingSecret: opt(t.pendingSecret),
          lastUsedStep: opt(t.lastUsedStep),
        }
      : undefined;
  }

  async saveTotp(userId: string, r: TotpRecord | null): Promise<void> {
    if (!r) {
      await this.db.mfaTotp.deleteMany({ where: { userId } });
      return;
    }
    // GREATEST: never lower a step a concurrent claimTotpStep() just claimed.
    await this.db.$executeRaw`
      INSERT INTO mfa_totp (user_id, secret, confirmed, pending_secret, last_used_step)
      VALUES (${userId}, ${r.secret}, ${r.confirmed}, ${r.pendingSecret ?? null}, ${r.lastUsedStep ?? null})
      ON CONFLICT (user_id) DO UPDATE SET
        secret = EXCLUDED.secret,
        confirmed = EXCLUDED.confirmed,
        pending_secret = EXCLUDED.pending_secret,
        last_used_step = GREATEST(mfa_totp.last_used_step, EXCLUDED.last_used_step)`;
  }

  async claimTotpStep(userId: string, step: number): Promise<boolean> {
    const n = await this.db.$executeRaw`
      UPDATE mfa_totp SET last_used_step = ${step}
       WHERE user_id = ${userId} AND (last_used_step IS NULL OR last_used_step < ${step})`;
    return n > 0;
  }

  async saveRecoveryCodes(userId: string, hashes: string[]): Promise<void> {
    await this.db.$transaction([
      this.db.mfaRecoveryCode.deleteMany({ where: { userId } }),
      this.db.mfaRecoveryCode.createMany({
        data: hashes.map((hash) => ({ userId, hash })),
      }),
    ]);
  }

  async consumeRecoveryCode(userId: string, hash: string): Promise<boolean> {
    return (
      (await this.db.mfaRecoveryCode.deleteMany({ where: { userId, hash } }))
        .count > 0
    );
  }

  countRecoveryCodes(userId: string): Promise<number> {
    return this.db.mfaRecoveryCode.count({ where: { userId } });
  }

  async recordMfaFailure(
    userId: string,
    windowMs: number,
    now: number,
  ): Promise<number> {
    const since = BigInt(now - windowMs);
    await this.db.mfaFailure.deleteMany({
      where: { userId, at: { lte: since } },
    });
    await this.db.mfaFailure.create({ data: { userId, at: BigInt(now) } });
    return this.db.mfaFailure.count({ where: { userId, at: { gt: since } } });
  }

  countMfaFailures(
    userId: string,
    windowMs: number,
    now: number,
  ): Promise<number> {
    return this.db.mfaFailure.count({
      where: { userId, at: { gt: BigInt(now - windowMs) } },
    });
  }

  async clearMfaFailures(userId: string): Promise<void> {
    await this.db.mfaFailure.deleteMany({ where: { userId } });
  }
}

function toSession(s: {
  id: string;
  userId: string;
  createdAt: Date;
  expiresAt: Date;
  lastActiveAt: Date;
  mfa: string | null;
  metadata: unknown;
}): SessionRecord {
  return {
    id: s.id,
    userId: s.userId,
    createdAt: s.createdAt,
    expiresAt: s.expiresAt,
    lastActiveAt: s.lastActiveAt,
    mfa: opt(s.mfa) as SessionRecord['mfa'],
    metadata: opt(s.metadata) as SessionRecord['metadata'],
  };
}
