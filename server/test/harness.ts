/**
 * Boots the app on TEST_DATABASE_URL for e2e tests. The database is RESET first.
 * One app per test file; files run one at a time (vitest.config.e2e.ts).
 */
import 'dotenv/config';
import { execSync } from 'node:child_process';
import type { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { PasswordHasher } from '@nestjs/authentication';
import { InMemoryMailTransport, MailTransport } from '@nestjs/mail';
import { RateLimitGuard } from '../src/common/rate-limit.guard.js';
import request from 'supertest';
import { expect, vi } from 'vitest';

export const TEST_DB = process.env.TEST_DATABASE_URL;
export const WEB = 'http://localhost:5173';
export const hasher = new PasswordHasher({ logN: 10 });
type Headers = Record<string, string>;

/** host + database name: pooled (6543) and direct (5432) URLs of one database must match. */
const dbIdentity = (url?: string) => {
  if (!url) return undefined;
  const u = new URL(url);
  return `${u.hostname}${u.pathname}`;
};

let app: INestApplication;
let prisma: any; // PrismaService

/** `env` is applied last: e.g. GOOGLE_CLIENT_ID for the Drive tests (Google itself is always stubbed). */
export async function startApp(env: Record<string, string> = {}) {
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
    GEOIP_ENABLED: 'true',
  });
  delete process.env.GOOGLE_CLIENT_ID;
  delete process.env.RESEND_API_KEY;
  Object.assign(process.env, env);
  execSync('npx prisma migrate reset --force', {
    stdio: 'inherit',
    env: process.env,
  });

  const { AppModule } = await import('../src/app.module.js');
  const { PrismaService } = await import('../src/prisma/prisma.service.js');
  const { configureApp } = await import('../src/app.setup.js');
  const { BUILT_IN_ROLES } = await import('../src/rbac/permissions.js');

  const { GeoIpService } = await import('../src/account/geoip.service.js');
  // Never call api.country.is from tests: every public IP "is" in Surat, Gujarat.
  vi.spyOn(GeoIpService.prototype, 'fetchFromApi').mockResolvedValue(
    FAKE_LOCATION,
  );

  const mail = new InMemoryMailTransport();
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PasswordHasher)
    .useValue(hasher)
    .overrideProvider(MailTransport)
    .useValue(mail)
    .overrideGuard(RateLimitGuard)
    .useValue({ canActivate: () => true })
    .compile();
  app = moduleRef.createNestApplication<NestExpressApplication>();
  configureApp(app as NestExpressApplication, WEB);
  await app.init();
  prisma = app.get(PrismaService);

  const roles: Record<string, { id: string }> = {};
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
  const { seedLookups } = await import('../src/settings/lookup-lists.js');
  await seedLookups(prisma.base);
  const admin = await prisma.base.user.create({
    data: {
      email: 'admin@topcity.test',
      name: 'Admin',
      roleId: roles.Admin!.id,
      status: 'ACTIVE',
      passwordHash: await hasher.hash('admin-password'),
    },
  });
  const adminCookie = await login('admin@topcity.test', 'admin-password');
  return { app, prisma, mail, roles, adminId: admin.id as string, adminCookie };
}

/** An ACTIVE user with a password, for tests that need more accounts. */
export async function createUser(
  email: string,
  roleId: string,
  password = 'user-password',
) {
  const user = await prisma.base.user.create({
    data: {
      email,
      name: email.split('@')[0],
      roleId,
      status: 'ACTIVE',
      passwordHash: await hasher.hash(password),
    },
  });
  return user.id as string;
}

const send = (req: request.Test, headers: Headers) => {
  for (const [k, v] of Object.entries(headers)) req.set(k, v);
  return req;
};

/** Signs in by password and returns the session cookie. */
export async function login(
  email: string,
  password: string,
  headers: Headers = {},
) {
  const res = await send(
    request(app.getHttpServer()).post('/auth/login').set('Origin', WEB),
    headers,
  )
    .send({ email, password })
    .expect(200);
  return cookieOf(res);
}
export const cookieOf = (res: request.Response) =>
  ([res.headers['set-cookie']].flat()[0] as string).split(';')[0]!;
export const as = (cookie: string, headers: Headers = {}) => ({
  get: (url: string) =>
    send(request(app.getHttpServer()).get(url).set('Cookie', cookie), headers),
  post: (url: string, body?: object) =>
    send(
      request(app.getHttpServer())
        .post(url)
        .set('Cookie', cookie)
        .set('Origin', WEB),
      headers,
    ).send(body),
  patch: (url: string, body?: object) =>
    send(
      request(app.getHttpServer())
        .patch(url)
        .set('Cookie', cookie)
        .set('Origin', WEB),
      headers,
    ).send(body),
  put: (url: string, body?: object) =>
    send(
      request(app.getHttpServer())
        .put(url)
        .set('Cookie', cookie)
        .set('Origin', WEB),
      headers,
    ).send(body),
  delete: (url: string, body?: object) =>
    send(
      request(app.getHttpServer())
        .delete(url)
        .set('Cookie', cookie)
        .set('Origin', WEB),
      headers,
    ).send(body),
});
export const anon = (headers: Headers = {}) => ({
  get: (url: string) => send(request(app.getHttpServer()).get(url), headers),
  post: (url: string, body?: object) =>
    send(
      request(app.getHttpServer()).post(url).set('Origin', WEB),
      headers,
    ).send(body),
});
/** A multipart upload of `csv` as the "file" field. */
export const upload = (
  cookie: string,
  url: string,
  csv: string | Buffer,
  filename = 'customers.csv',
) =>
  request(app.getHttpServer())
    .post(url)
    .set('Cookie', cookie)
    .set('Origin', WEB)
    .attach('file', Buffer.from(csv), filename);
/** Asserts the error envelope and returns its errorCode. */
export const errorOf = (res: request.Response) => {
  expect(res.body).toMatchObject({ success: false, statusCode: res.status });
  return res.body.errorCode as string;
};
export const lastAudit = (where: object) =>
  prisma.base.auditLog.findFirst({
    where,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  });

export const FAKE_LOCATION = {
  status: 'RESOLVED' as const,
  countryCode: 'IN',
  region: 'GJ',
  city: 'Surat',
};
/** A public IP for X-Forwarded-For (trust proxy is 1 hop), so the location lookup runs. */
export const PUBLIC_IP = { 'X-Forwarded-For': '8.8.8.8' };

/** The newest login_events row of a user once its location is filled in. */
export async function waitForLocation(userId: string) {
  return vi.waitFor(
    async () => {
      const row = await prisma.base.loginEvent.findFirst({
        where: { userId },
        orderBy: { id: 'desc' },
      });
      expect(row?.locationStatus).not.toBe('PENDING');
      return row;
    },
    { timeout: 20_000, interval: 250 },
  );
}
