/**
 * Phase 1 end-to-end tests against a real PostgreSQL 16 database.
 *
 *   TEST_DATABASE_URL=postgresql://... npm run test:e2e
 *
 * TEST_DATABASE_URL must point at a database used ONLY for tests: it is reset
 * (every table dropped) at the start of the run. Skipped when it is not set.
 */
import 'dotenv/config';
import { execSync } from 'node:child_process';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PasswordHasher } from '@nestjs/authentication';
import { authenticationStoreContract } from '@nestjs/authentication/testing';
import { InMemoryMailTransport, MailTransport } from '@nestjs/mail';
import { ThrottlerGuard } from '@nestjs/throttler';
import request from 'supertest';
import { createHmac } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { PrismaAuthStore } from '../src/auth/auth-store.js';

const TEST_DB = process.env.TEST_DATABASE_URL;
/** host + database name: pooled (6543) and direct (5432) URLs of one database must match. */
const dbIdentity = (url?: string) => {
  if (!url) return undefined;
  const u = new URL(url);
  return `${u.hostname}${u.pathname}`;
};
const WEB = 'http://localhost:5173';
const hasher = new PasswordHasher({ logN: 10 });

/** RFC 6238 TOTP (SHA-1, 6 digits, 30 s steps): what an authenticator app shows for `step`. */
function totp(uri: string, step: number) {
  const params = new URL(uri).searchParams;
  expect(params.get('algorithm') ?? 'SHA1').toBe('SHA1');
  expect(params.get('digits') ?? '6').toBe('6');
  expect(params.get('period') ?? '30').toBe('30');
  const bits = params
    .get('secret')!
    .replace(/=+$/, '')
    .toUpperCase()
    .split('') // base32 is ASCII
    .map((c) =>
      'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
        .indexOf(c)
        .toString(2)
        .padStart(5, '0'),
    )
    .join('');
  const key = Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const h = createHmac('sha1', key).update(counter).digest();
  const offset = h[h.length - 1]! & 0xf;
  return String((h.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(
    6,
    '0',
  );
}
const currentStep = () => Math.floor(Date.now() / 30_000);

describe.skipIf(!TEST_DB)('Phase 1 foundation (e2e)', () => {
  let app: INestApplication;
  let prisma: any; // PrismaService
  let mail: InMemoryMailTransport;
  let roles: Record<string, { id: string }>;
  let adminCookie: string;
  let adminId: string;

  /** Signs in by password and returns the session cookie. */
  async function login(email: string, password: string) {
    const res = await request(app.getHttpServer())
      .post('/auth/login')
      .set('Origin', WEB)
      .send({ email, password })
      .expect(200);
    return cookieOf(res);
  }
  const cookieOf = (res: request.Response) =>
    ([res.headers['set-cookie']].flat()[0] as string).split(';')[0];
  const as = (cookie: string) => ({
    get: (url: string) =>
      request(app.getHttpServer()).get(url).set('Cookie', cookie),
    post: (url: string, body?: object) =>
      request(app.getHttpServer())
        .post(url)
        .set('Cookie', cookie)
        .set('Origin', WEB)
        .send(body),
    patch: (url: string, body?: object) =>
      request(app.getHttpServer())
        .patch(url)
        .set('Cookie', cookie)
        .set('Origin', WEB)
        .send(body),
    delete: (url: string, body?: object) =>
      request(app.getHttpServer())
        .delete(url)
        .set('Cookie', cookie)
        .set('Origin', WEB)
        .send(body),
  });
  const anon = () => ({
    post: (url: string, body?: object) =>
      request(app.getHttpServer()).post(url).set('Origin', WEB).send(body),
  });
  /** Asserts the error envelope and returns its errorCode. */
  const errorOf = (res: request.Response) => {
    expect(res.body).toMatchObject({ success: false, statusCode: res.status });
    return res.body.errorCode as string;
  };
  const lastAudit = (where: object) =>
    prisma.base.auditLog.findFirst({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });

  beforeAll(async () => {
    const real = [process.env.DATABASE_URL, process.env.DIRECT_URL].map(
      dbIdentity,
    );
    if (real.includes(dbIdentity(TEST_DB)))
      throw new Error(
        'TEST_DATABASE_URL names the same database as DATABASE_URL/DIRECT_URL. The test database is reset: use a separate one.',
      );
    Object.assign(process.env, {
      DATABASE_URL: TEST_DB,
      DIRECT_URL: TEST_DB,
      APP_URL: 'http://localhost:3000',
      WEB_ORIGIN: WEB,
      ENCRYPTION_KEY: 'test-encryption-key-0123456789abcdef',
      NODE_ENV: 'test',
    });
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.RESEND_API_KEY;
    execSync('npx prisma migrate reset --force', {
      stdio: 'inherit',
      env: process.env,
    });

    const { AppModule } = await import('../src/app.module.js');
    const { PrismaService } = await import('../src/prisma/prisma.service.js');
    const { requestContextMiddleware } =
      await import('../src/common/request-context.js');
    const { createValidationPipe } =
      await import('../src/common/api-response.js');
    const { BUILT_IN_ROLES } = await import('../src/rbac/permissions.js');

    mail = new InMemoryMailTransport();
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PasswordHasher)
      .useValue(hasher)
      .overrideProvider(MailTransport)
      .useValue(mail)
      .overrideGuard(ThrottlerGuard)
      .useValue({ canActivate: () => true })
      .compile();
    app = moduleRef.createNestApplication();
    app.use(requestContextMiddleware);
    app.useGlobalPipes(createValidationPipe());
    (app as any).enableCsrfProtection?.({ trustedOrigins: [WEB] });
    await app.init();
    prisma = app.get(PrismaService);

    roles = {};
    for (const r of BUILT_IN_ROLES) {
      roles[r.name] = await prisma.base.role.create({
        data: {
          name: r.name,
          description: r.description,
          dataScope: r.dataScope,
          permissions: [...r.permissions],
          isSystem: true,
        },
      });
    }
    const admin = await prisma.base.user.create({
      data: {
        email: 'admin@topcity.test',
        name: 'Admin',
        roleId: roles.Admin.id,
        status: 'ACTIVE',
        passwordHash: await hasher.hash('admin-password'),
      },
    });
    adminId = admin.id;
    adminCookie = await login('admin@topcity.test', 'admin-password');
  }, 120_000);

  afterAll(async () => {
    await app?.close();
  });

  describe('auth', () => {
    it('GET /me returns the role, permissions and scope', async () => {
      const me = await as(adminCookie).get('/me').expect(200);
      expect(me.body).toMatchObject({
        success: true,
        statusCode: 200,
        requestId: expect.any(String),
      });
      expect(me.body.data).toMatchObject({
        email: 'admin@topcity.test',
        role: { name: 'Admin', dataScope: 'ALL' },
        mfaEnabled: false,
      });
      expect(me.body.data.permissions).toContain('role.manage');
    });

    it('a wrong password and an unknown email get the same 401, and the failure is logged', async () => {
      const a = await request(app.getHttpServer())
        .post('/auth/login')
        .set('Origin', WEB)
        .send({ email: 'admin@topcity.test', password: 'nope' });
      const b = await request(app.getHttpServer())
        .post('/auth/login')
        .set('Origin', WEB)
        .send({ email: 'ghost@topcity.test', password: 'nope' });
      expect([a.status, b.status]).toEqual([401, 401]);
      expect(errorOf(a)).toBe('INVALID_CREDENTIALS');
      expect(a.body.message).toBe(b.body.message);
      expect(await lastAudit({ action: 'auth.login_failed' })).toMatchObject({
        actorType: 'SYSTEM',
        meta: { email: 'ghost@topcity.test' },
      });
    });

    it('invalid input gets 400 VALIDATION_ERROR with the failing fields', async () => {
      const res = await as(adminCookie)
        .post('/users', { email: 'not-an-email', name: '' })
        .expect(400);
      expect(errorOf(res)).toBe('VALIDATION_ERROR');
      expect(res.body.details.map((d: { field: string }) => d.field)).toEqual(
        expect.arrayContaining(['email', 'roleId']),
      );
    });

    it('invite -> accept -> signed in', async () => {
      const res = await as(adminCookie)
        .post('/users', {
          email: 'Sam@TopCity.test',
          name: 'Sam',
          roleId: roles.Salesperson.id,
        })
        .expect(201);
      expect(res.body).toMatchObject({ success: true, statusCode: 201 });
      expect(res.body.data).toMatchObject({
        email: 'sam@topcity.test',
        status: 'INVITED',
        inviteSent: true,
      });
      const token = /token=([\w-]+)/.exec(
        mail.assertSent({ to: 'sam@topcity.test' }).text ?? '',
      )![1];

      const accepted = await request(app.getHttpServer())
        .post('/auth/invite/accept')
        .set('Origin', WEB)
        .send({ token, password: 'sam-password' })
        .expect(200);
      const me = await as(cookieOf(accepted)).get('/me').expect(200);
      expect(me.body.data.role.name).toBe('Salesperson');

      // single use
      const reused = await request(app.getHttpServer())
        .post('/auth/invite/accept')
        .set('Origin', WEB)
        .send({ token, password: 'other-password' })
        .expect(400);
      expect(errorOf(reused)).toBe('INVALID_TOKEN');
    });
  });

  describe('RBAC', () => {
    it('a salesperson cannot manage roles; an admin can', async () => {
      const sam = await login('sam@topcity.test', 'sam-password');
      await as(sam)
        .post('/roles', { name: 'Nope', permissions: [], dataScope: 'OWN' })
        .expect(403);
      await as(adminCookie)
        .post('/roles', {
          name: 'Senior sales',
          permissions: ['customer.read', 'customer.export'],
          dataScope: 'DEPT',
        })
        .expect(201);
    });

    it('built-in roles are locked; a clone is editable', async () => {
      expect(
        errorOf(
          await as(adminCookie)
            .patch(`/roles/${roles.Manager.id}`, { name: 'Boss' })
            .expect(403),
        ),
      ).toBe('ROLE_LOCKED');
      const clone = await as(adminCookie)
        .post(`/roles/${roles.Manager.id}/clone`, { name: 'Regional manager' })
        .expect(201);
      expect(clone.body.data.isSystem).toBe(false);
      await as(adminCookie)
        .patch(`/roles/${clone.body.data.id}`, { dataScope: 'ALL' })
        .expect(200);
    });

    it('unknown permission codes are rejected', async () => {
      const res = await as(adminCookie)
        .post('/roles', {
          name: 'Bad',
          permissions: ['customer.fly'],
          dataScope: 'OWN',
        })
        .expect(400);
      expect(errorOf(res)).toBe('UNKNOWN_PERMISSION');
    });

    it('the last admin cannot be demoted or disabled', async () => {
      expect(
        errorOf(
          await as(adminCookie)
            .patch(`/users/${adminId}`, { roleId: roles.Viewer.id })
            .expect(409),
        ),
      ).toBe('LAST_ADMIN');
      expect(
        errorOf(
          await as(adminCookie).post(`/users/${adminId}/disable`).expect(400),
        ),
      ).toBe('CANNOT_DISABLE_SELF');
    });

    it('disabling a user ends their sessions at once', async () => {
      const sam = await login('sam@topcity.test', 'sam-password');
      const { id } = await prisma.base.user.findUnique({
        where: { email: 'sam@topcity.test' },
      });
      await as(adminCookie).post(`/users/${id}/disable`).expect(200);
      await as(sam).get('/me').expect(401);
      await as(adminCookie).post(`/users/${id}/enable`).expect(200);
    });
  });

  describe('event log', () => {
    it('a change through the API is logged with its actor, request and changed fields only', async () => {
      const dept = await as(adminCookie)
        .post('/departments', { name: 'Export' })
        .expect(201);
      await as(adminCookie)
        .patch(`/departments/${dept.body.data.id}`, { name: 'Export sales' })
        .set('x-request-id', 'e2e-req-1')
        .expect(200);
      const row = await lastAudit({
        entity: 'departments',
        entityId: dept.body.data.id,
        action: 'UPDATE',
      });
      expect(row).toMatchObject({
        actorType: 'USER',
        actorId: adminId,
        requestId: 'e2e-req-1',
        before: { name: 'Export' },
        after: { name: 'Export sales' },
      });
    });

    it('a write with no actor (script, job, raw SQL) is logged as SYSTEM', async () => {
      await prisma.base
        .$executeRaw`UPDATE users SET name = 'Admin (renamed by script)' WHERE email = 'admin@topcity.test'`;
      expect(
        await lastAudit({
          entity: 'users',
          entityId: adminId,
          action: 'UPDATE',
        }),
      ).toMatchObject({ actorType: 'SYSTEM', actorId: null });
    });

    it('every table has created_at and updated_at, and raw SQL updates bump updated_at', async () => {
      const missing = await prisma.base.$queryRaw`
        SELECT t.table_name FROM information_schema.tables t
        WHERE t.table_schema = 'public' AND t.table_type IN ('BASE TABLE', 'PARTITIONED TABLE') AND t.table_name <> '_prisma_migrations'
          AND (SELECT count(*) FROM information_schema.columns c
               WHERE c.table_schema = 'public' AND c.table_name = t.table_name AND c.column_name IN ('created_at', 'updated_at')) < 2`;
      expect(missing).toEqual([]);

      // Compared in Postgres (microseconds), not as JS Dates (milliseconds).
      const [{ t0 }] = await prisma.base
        .$queryRaw`SELECT clock_timestamp()::text AS t0`;
      await prisma.base
        .$executeRaw`UPDATE users SET name = 'Admin' WHERE id = ${adminId}::uuid`;
      const [{ bumped }] = await prisma.base
        .$queryRaw`SELECT updated_at >= ${t0}::timestamptz AS bumped FROM users WHERE id = ${adminId}::uuid`;
      expect(bumped).toBe(true);
    });

    it('password hashes never reach the log', async () => {
      const rows = await prisma.base.auditLog.findMany({
        where: { entity: 'users' },
      });
      for (const r of rows) {
        expect(JSON.stringify(r.after ?? {})).not.toMatch(/scrypt|\$/);
        if (r.after && 'password_hash' in r.after)
          expect(r.after.password_hash).toBe('[redacted]');
      }
    });

    it('audit_log is append-only', async () => {
      await expect(
        prisma.base.$executeRaw`UPDATE audit_log SET action = 'x'`,
      ).rejects.toThrow(/append-only/);
      await expect(
        prisma.base.$executeRaw`DELETE FROM audit_log`,
      ).rejects.toThrow(/append-only/);
      await expect(prisma.base.$executeRaw`TRUNCATE audit_log`).rejects.toThrow(
        /append-only/,
      );
    });

    it('audit_maintain keeps 12 months and drops older partitions', async () => {
      const month = (ago: number) => {
        const d = new Date();
        d.setUTCDate(1);
        d.setUTCMonth(d.getUTCMonth() - ago);
        return d.toISOString().slice(0, 7); // YYYY-MM
      };
      const create = (ym: string) => {
        const [y, m] = ym.split('-').map(Number);
        const next = new Date(Date.UTC(y!, m!, 1)).toISOString().slice(0, 10);
        return prisma.base.$executeRawUnsafe(
          `CREATE TABLE IF NOT EXISTS audit_parts.audit_log_${ym.replace('-', '_')} PARTITION OF audit_log FOR VALUES FROM ('${ym}-01') TO ('${next}')`,
        );
      };
      await create(month(11));
      await create(month(13));
      await prisma.base.$executeRaw`SELECT audit_maintain(12)`;
      const exists = async (ym: string) =>
        (
          await prisma.base.$queryRawUnsafe(
            `SELECT to_regclass('audit_parts.audit_log_${ym.replace('-', '_')}') IS NOT NULL AS e`,
          )
        )[0].e;
      expect(await exists(month(11))).toBe(true);
      expect(await exists(month(13))).toBe(false);
      expect(await exists(month(-2))).toBe(true); // future partitions created
    });

    it('GET /audit-logs pages with a cursor and needs audit.view', async () => {
      const page = await as(adminCookie).get('/audit-logs?limit=2').expect(200);
      expect(page.body.data).toHaveLength(2);
      const next = await as(adminCookie)
        .get(`/audit-logs?limit=2&cursor=${page.body.meta.nextCursor}`)
        .expect(200);
      expect(next.body.data[0].id).not.toBe(page.body.data[0].id);
      const sam = await login('sam@topcity.test', 'sam-password');
      await as(sam).get('/audit-logs').expect(403);
    });
  });

  // After the tests above: these change sam's password and 2FA.
  describe('account security', () => {
    const email = 'sam@topcity.test';
    let samId: string;
    beforeAll(async () => {
      samId = (await prisma.base.user.findUnique({ where: { email } })).id;
    });

    it('TOTP 2FA: enroll -> confirm -> code needed at login -> recovery code works once -> disable', async () => {
      let sam = await login(email, 'sam-password');
      const { uri } = (await as(sam).post('/me/mfa/enroll').expect(201)).body
        .data;
      expect(uri).toMatch(/^otpauth:\/\/totp\//);

      const step = currentStep();
      const wrong = await as(sam)
        .post('/me/mfa/confirm', { code: totp(uri, step + 5) })
        .expect(400);
      expect(errorOf(wrong)).toBe('INVALID_MFA_CODE');
      const confirmed = await as(sam)
        .post('/me/mfa/confirm', { code: totp(uri, step) })
        .expect(200);
      const [recoveryCode] = confirmed.body.data.recoveryCodes as string[];
      expect(recoveryCode).toBeTruthy();
      expect(
        await lastAudit({ action: 'auth.mfa.enabled', actorId: samId }),
      ).toBeTruthy();
      // Confirming rotates the session to `mfa: verified` under a new id: the old cookie is dead.
      expect(confirmed.headers['set-cookie']).toBeDefined();
      await as(sam).get('/me').expect(401);
      sam = cookieOf(confirmed);
      // Once confirmed, a new enrollment is refused (before that, enroll just issues a fresh secret).
      expect(errorOf(await as(sam).post('/me/mfa/enroll').expect(409))).toBe(
        'MFA_ALREADY_ENABLED',
      );
      await as(sam).post('/auth/logout').expect(200);

      // The password alone now gives only a pending session.
      const pending = await anon()
        .post('/auth/login', { email, password: 'sam-password' })
        .expect(200);
      expect(pending.body.data).toEqual({ mfaRequired: true });
      const pendingCookie = cookieOf(pending);
      await as(pendingCookie).get('/me').expect(401);
      const verified = await as(pendingCookie)
        .post('/auth/mfa/verify', { recoveryCode })
        .expect(200);
      sam = verified.headers['set-cookie'] ? cookieOf(verified) : pendingCookie;
      expect((await as(sam).get('/me').expect(200)).body.data.mfaEnabled).toBe(
        true,
      );

      // A recovery code works once.
      const again = cookieOf(
        await anon()
          .post('/auth/login', { email, password: 'sam-password' })
          .expect(200),
      );
      expect(
        errorOf(
          await as(again)
            .post('/auth/mfa/verify', { recoveryCode })
            .expect(401),
        ),
      ).toBe('INVALID_MFA_CODE');

      // Turning it off needs a fresh code (the confirm step is spent; +1 is inside the ±1 window).
      await as(sam)
        .delete('/me/mfa', { code: totp(uri, step + 1) })
        .expect(200);
      expect((await as(sam).get('/me').expect(200)).body.data.mfaEnabled).toBe(
        false,
      );
      expect(
        await lastAudit({ action: 'auth.mfa.disabled', actorId: samId }),
      ).toBeTruthy();
    });

    it('forgot -> reset password: one-time link, ends every session, old password stops working', async () => {
      const sam = await login(email, 'sam-password');
      mail.clear();
      await anon().post('/auth/password/forgot', { email }).expect(202);
      // The reset mail goes out after the 202 (the answer must not reveal whether the account exists).
      const sent = await vi.waitFor(
        () => mail.assertSent({ to: email, subject: /Reset/ }),
        { timeout: 30_000, interval: 250 },
      );
      const token = /token=([\w-]+)/.exec(sent.text ?? '')![1]!;

      await anon()
        .post('/auth/password/reset', { token, password: 'sam-new-password' })
        .expect(200);
      await as(sam).get('/me').expect(401); // every session ended
      expect(
        errorOf(
          await anon()
            .post('/auth/login', { email, password: 'sam-password' })
            .expect(401),
        ),
      ).toBe('INVALID_CREDENTIALS');
      await login(email, 'sam-new-password');
      const reused = await anon()
        .post('/auth/password/reset', { token, password: 'other-password' })
        .expect(400);
      expect(errorOf(reused)).toBe('INVALID_TOKEN');
      expect(await lastAudit({ action: 'auth.password_reset' })).toBeTruthy();

      // Unknown email: the same 202, and no mail.
      mail.clear();
      await anon()
        .post('/auth/password/forgot', { email: 'ghost@topcity.test' })
        .expect(202);
      await new Promise((r) => setTimeout(r, 3_000));
      mail.assertNotSent({ to: 'ghost@topcity.test' });
    });
  });

  describe('auth store contract (@nestjs/authentication)', () => {
    const cases = authenticationStoreContract(
      async () => {
        await prisma.base.$executeRawUnsafe(
          'TRUNCATE sessions, email_tokens, oidc_states, mfa_totp, mfa_recovery_codes, mfa_failures',
        );
        const store = new PrismaAuthStore(prisma, {
          registerSource() {},
        } as any);
        store.maxPending = 5;
        return {
          sessions: store,
          emailTokens: store,
          oidcStates: store,
          mfa: store,
        };
      },
      {
        contracts: ['sessions', 'emailTokens', 'oidcStates', 'mfa'],
        concurrent: true,
        maxPending: 5,
      },
    );
    for (const c of cases) it(`${c.contract}: ${c.name}`, () => c.run());
  });
});
