/** Phase 2 e2e: settings, dropdown lists, profile, login history, devices. TEST_DATABASE_URL is reset. */
import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  anon,
  as,
  createUser,
  errorOf,
  lastAudit,
  login,
  PUBLIC_IP,
  startApp,
  TEST_DB,
  waitForLocation,
} from './harness.js';

const CHROME_WIN =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';

describe.skipIf(!TEST_DB)('Phase 2 (e2e)', () => {
  let app: INestApplication;
  let prisma: any;
  let roles: Record<string, { id: string }>;
  let adminId: string;
  let adminCookie: string;
  let salesCookie: string;
  let samId: string;

  beforeAll(async () => {
    ({ app, prisma, roles, adminId, adminCookie } = await startApp());
    await createUser('sales@topcity.test', roles.Salesperson!.id);
    salesCookie = await login('sales@topcity.test', 'user-password');
  });
  afterAll(async () => {
    await app?.close();
  });

  describe('dropdown lists', () => {
    it('countries are seeded with ISO codes and English names', async () => {
      const res = await as(salesCookie).get('/lookups/country').expect(200);
      expect(res.body.data).toHaveLength(249);
      expect(res.body.data).toContainEqual(
        expect.objectContaining({ code: 'IN', name: 'India', isActive: true }),
      );
    });

    it('create, case-insensitive duplicate, deactivate, ?all=true; changes are logged', async () => {
      const created = await as(adminCookie)
        .post('/lookups/source', { name: 'Trade fair' })
        .expect(201);
      const id = created.body.data.id;
      expect(
        errorOf(
          await as(adminCookie)
            .post('/lookups/source', { name: 'trade FAIR' })
            .expect(409),
        ),
      ).toBe('ALREADY_EXISTS');
      await as(adminCookie)
        .patch(`/lookups/source/${id}`, { isActive: false })
        .expect(200);
      const names = (res: any) =>
        res.body.data.map((v: { name: string }) => v.name);
      expect(
        names(await as(adminCookie).get('/lookups/source').expect(200)),
      ).not.toContain('Trade fair');
      expect(
        names(
          await as(adminCookie).get('/lookups/source?all=true').expect(200),
        ),
      ).toContain('Trade fair');
      expect(
        await lastAudit({
          entity: 'lookup_values',
          entityId: id,
          action: 'UPDATE',
        }),
      ).toMatchObject({
        actorId: adminId,
        after: { is_active: false },
      });
    });

    it('an id from another list and an unknown list are 404 LOOKUP_NOT_FOUND', async () => {
      const grade = (await as(adminCookie).get('/lookups/grade').expect(200))
        .body.data[0];
      expect(
        errorOf(
          await as(adminCookie)
            .patch(`/lookups/type/${grade.id}`, { name: 'X' })
            .expect(404),
        ),
      ).toBe('LOOKUP_NOT_FOUND');
      expect(
        errorOf(await as(adminCookie).get('/lookups/colour').expect(404)),
      ).toBe('LOOKUP_NOT_FOUND');
    });

    it('a salesperson reads lists but cannot change them or see inactive values', async () => {
      await as(salesCookie).post('/lookups/grade', { name: 'D' }).expect(403);
      await as(salesCookie).get('/lookups/grade?all=true').expect(403);
      await anon().get('/lookups/grade').expect(401);
    });
  });

  describe('company settings', () => {
    it('branding is public; full settings need sign-in; changes need settings.manage and are logged', async () => {
      expect(
        (await anon().get('/settings/branding').expect(200)).body.data,
      ).toEqual({ crmName: 'TopCity Light CRM', logoUrl: null });
      await anon().get('/settings').expect(401);
      expect(
        (await as(salesCookie).get('/settings').expect(200)).body.data,
      ).toMatchObject({ timezone: 'Asia/Kolkata' });
      await as(salesCookie).patch('/settings', { crmName: 'Nope' }).expect(403);

      const res = await as(adminCookie)
        .patch('/settings', {
          crmName: 'TopCity CRM',
          timezone: 'Asia/Dubai',
          countryCode: 'ae',
        })
        .expect(200);
      expect(res.body.data).toMatchObject({
        crmName: 'TopCity CRM',
        timezone: 'Asia/Dubai',
        countryCode: 'AE',
      });
      expect(
        await lastAudit({ entity: 'company_settings', action: 'UPDATE' }),
      ).toMatchObject({
        actorId: adminId,
        after: {
          crm_name: 'TopCity CRM',
          timezone: 'Asia/Dubai',
          country_code: 'AE',
        },
      });
    });

    it('rejects bad values with per-field details', async () => {
      const res = await as(adminCookie)
        .patch('/settings', {
          timezone: 'Mars/Base',
          logoUrl: 'http://x.test/l.png',
          countryCode: 'XX',
        })
        .expect(400);
      expect(errorOf(res)).toBe('VALIDATION_ERROR');
      expect(
        res.body.details.map((d: { field: string }) => d.field).sort(),
      ).toEqual(['countryCode', 'logoUrl', 'timezone']);
    });
  });

  describe('login history', () => {
    beforeAll(async () => {
      samId = await createUser(
        'sam@topcity.test',
        roles.Salesperson!.id,
        'sam-password',
      );
    });

    it('a password login is recorded with device and location', async () => {
      await login('sam@topcity.test', 'sam-password', {
        ...PUBLIC_IP,
        'User-Agent': CHROME_WIN,
      });
      expect(await waitForLocation(samId)).toMatchObject({
        success: true,
        method: 'password',
        mfaPending: false,
        ip: '8.8.8.8',
        browser: 'Chrome 131',
        os: 'Windows',
        deviceType: 'desktop',
        locationStatus: 'RESOLVED',
        countryCode: 'IN',
        region: 'GJ',
        city: 'Surat',
      });
    });

    it('a local IP gets UNKNOWN without a lookup', async () => {
      await login('sam@topcity.test', 'sam-password', { 'User-Agent': IPHONE });
      expect(await waitForLocation(samId)).toMatchObject({
        locationStatus: 'UNKNOWN',
        os: 'iOS 17',
        deviceType: 'mobile',
      });
    });

    it('a wrong password on a real account is recorded; an unknown email is not', async () => {
      const before = await prisma.base.loginEvent.count();
      await anon()
        .post('/auth/login', { email: 'sam@topcity.test', password: 'nope' })
        .expect(401);
      await anon()
        .post('/auth/login', { email: 'ghost@topcity.test', password: 'nope' })
        .expect(401);
      const added = await prisma.base.loginEvent.findMany({
        orderBy: { id: 'desc' },
        take: (await prisma.base.loginEvent.count()) - before,
      });
      expect(added).toHaveLength(1);
      expect(added[0]).toMatchObject({
        userId: samId,
        success: false,
        failureReason: 'wrong_password',
      });
    });

    it('the daily job deletes rows older than 12 months and keeps younger ones', async () => {
      const monthsAgo = (n: number) =>
        new Date(Date.now() - n * 30.5 * 24 * 3600_000);
      const old = await prisma.base.loginEvent.create({
        data: {
          userId: samId,
          at: monthsAgo(13),
          success: true,
          method: 'password',
          locationStatus: 'UNKNOWN',
        },
      });
      const young = await prisma.base.loginEvent.create({
        data: {
          userId: samId,
          at: monthsAgo(11),
          success: true,
          method: 'password',
          locationStatus: 'UNKNOWN',
        },
      });
      const { LoginHistoryJob } =
        await import('../src/account/login-history.job.js');
      await app.get(LoginHistoryJob).run();
      expect(
        await prisma.base.loginEvent.findUnique({ where: { id: old.id } }),
      ).toBeNull();
      expect(
        await prisma.base.loginEvent.findUnique({ where: { id: young.id } }),
      ).not.toBeNull();
    });
  });

  describe('profile', () => {
    it('GET /me has the profile and the previous sign-in with its location', async () => {
      const cookie = await login('sam@topcity.test', 'sam-password', PUBLIC_IP);
      const me = (await as(cookie).get('/me').expect(200)).body.data;
      expect(me).toMatchObject({
        email: 'sam@topcity.test',
        phone: null,
        avatarUrl: null,
        department: null,
        role: { name: 'Salesperson' },
        mfaEnabled: false,
      });
      expect(me.lastLogin).toMatchObject({
        success: true,
        location: { status: expect.any(String) },
      });
    });

    it('PATCH /me changes name, phone and avatar only, and is logged', async () => {
      const cookie = await login('sam@topcity.test', 'sam-password');
      const res = await as(cookie)
        .patch('/me', {
          name: 'Sam S',
          phone: '+91 98765 43210',
          avatarUrl: 'https://cdn.topcity.test/sam.png',
          roleId: roles.Admin!.id,
        })
        .expect(200);
      expect(res.body.data).toMatchObject({
        name: 'Sam S',
        phone: '+91 98765 43210',
        avatarUrl: 'https://cdn.topcity.test/sam.png',
        role: { name: 'Salesperson' },
      });
      expect(
        await lastAudit({ action: 'user.profile_updated', actorId: samId }),
      ).toBeTruthy();
      expect(
        errorOf(
          await as(cookie)
            .patch('/me', { avatarUrl: 'http://insecure.test/a.png' })
            .expect(400),
        ),
      ).toBe('VALIDATION_ERROR');
    });

    it('password change: wrong current is 400; success keeps this device and signs out the others', async () => {
      const here = await login('sam@topcity.test', 'sam-password');
      const elsewhere = await login('sam@topcity.test', 'sam-password');
      const wrong = await as(here)
        .post('/me/password', {
          currentPassword: 'nope',
          newPassword: 'sam-password-2',
        })
        .expect(400);
      expect(errorOf(wrong)).toBe('INVALID_CURRENT_PASSWORD');

      const ok = await as(here)
        .post('/me/password', {
          currentPassword: 'sam-password',
          newPassword: 'sam-password-2',
        })
        .expect(200);
      expect(ok.body.data).toMatchObject({ passwordChanged: true });
      expect(ok.body.data.signedOutOtherSessions).toBeGreaterThanOrEqual(1);
      await as(here).get('/me').expect(200);
      await as(elsewhere).get('/me').expect(401);
      await login('sam@topcity.test', 'sam-password-2');
      expect(
        await lastAudit({ action: 'user.password_changed', entityId: samId }),
      ).toBeTruthy();
    });
  });
});
