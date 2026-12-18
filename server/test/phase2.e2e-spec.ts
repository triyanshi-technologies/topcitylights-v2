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
  startApp,
  TEST_DB,
} from './harness.js';

describe.skipIf(!TEST_DB)('Phase 2 (e2e)', () => {
  let app: INestApplication;
  let prisma: any;
  let roles: Record<string, { id: string }>;
  let adminId: string;
  let adminCookie: string;
  let salesCookie: string;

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
});
