/** Phase 3 e2e: customers. TEST_DATABASE_URL is reset. Tests never assume an absolute code number. */
import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { pgCode } from '../src/common/http-error.filter.js';
import {
  as,
  createUser,
  errorOf,
  lastAudit,
  login,
  startApp,
  TEST_DB,
} from './harness.js';

/** The SQLSTATE a raw statement failed with, or 'no error'. */
const failure = (p: Promise<unknown>) => p.then(() => 'no error', pgCode);

describe.skipIf(!TEST_DB)('Phase 3 (e2e)', () => {
  let app: INestApplication;
  let prisma: any;
  let roles: Record<string, { id: string }>;
  let adminId: string;
  let adminCookie: string;
  let salesId: string;
  let salesCookie: string;
  let otherId: string;
  let otherCookie: string;
  let viewerCookie: string;

  beforeAll(async () => {
    ({ app, prisma, roles, adminId, adminCookie } = await startApp());
    salesId = await createUser('sales@topcity.test', roles.Salesperson!.id);
    otherId = await createUser('other@topcity.test', roles.Salesperson!.id);
    await createUser('viewer@topcity.test', roles.Viewer!.id);
    salesCookie = await login('sales@topcity.test', 'user-password');
    otherCookie = await login('other@topcity.test', 'user-password');
    viewerCookie = await login('viewer@topcity.test', 'user-password');
  });
  afterAll(async () => {
    await app?.close();
  });

  /** Creates a customer through the API and returns its detail. */
  const create = async (cookie: string, body: object) =>
    (await as(cookie).post('/customers', body).expect(201)).body.data;
  const typeId = async (name: string): Promise<string> =>
    (await prisma.base.lookupValue.findFirst({ where: { list: 'TYPE', name } }))
      .id;
  const insert = async (name: string) =>
    (
      await prisma.base.$queryRaw`INSERT INTO customers (id, name, owner_id)
        VALUES (gen_random_uuid(), ${name}, ${adminId}::uuid) RETURNING id::text, code, code_number::text AS n`
    )[0];

  describe('database', () => {
    it('codes: the next sequence number in the number_series format, padded but never cut', async () => {
      const a = await insert('Db Seq A');
      expect(a.code).toBe(`CUST-${a.n.padStart(4, '0')}`);
      await prisma.base
        .$executeRaw`UPDATE number_series SET prefix = 'TY', suffix = '/X', min_digits = 1 WHERE id = 'customer'`;
      await prisma.base
        .$queryRaw`SELECT setval('customer_code_seq', 42, false)::text`;
      expect((await insert('Db Seq B')).code).toBe('TY42/X');
      await prisma.base
        .$executeRaw`UPDATE number_series SET prefix = 'CUST-', suffix = '', min_digits = 4 WHERE id = 'customer'`;
      await prisma.base
        .$executeRaw`DELETE FROM customers WHERE name LIKE 'Db Seq %'`;
    });

    it('search_text covers the customer and its contacts; derived columns never reach the event log', async () => {
      const { id } = (
        await prisma.base
          .$queryRaw`INSERT INTO customers (id, name, phone, owner_id)
          VALUES (gen_random_uuid(), 'Db MiXed Co', '+91 98765-43210', ${adminId}::uuid) RETURNING id::text`
      )[0];
      await prisma.base
        .$executeRaw`INSERT INTO customer_contacts (id, customer_id, name, email) VALUES
        (gen_random_uuid(), ${id}::uuid, 'Priya Shah', 'Priya@Example.com'), (gen_random_uuid(), ${id}::uuid, 'Ravi', NULL)`;
      const row = async () =>
        (
          await prisma.base
            .$queryRaw`SELECT name_key, search_text FROM customers WHERE id = ${id}::uuid`
        )[0];
      const r = await row();
      expect(r.name_key).toBe('db mixed co');
      expect(r.search_text).toContain('9876543210');
      expect(r.search_text).toContain('priya@example.com');
      expect(r.search_text).toContain('ravi');
      await prisma.base
        .$executeRaw`DELETE FROM customer_contacts WHERE customer_id = ${id}::uuid AND name = 'Priya Shah'`;
      expect((await row()).search_text).not.toContain('priya');
      expect(
        await lastAudit({
          entity: 'customers',
          entityId: id,
          action: 'UPDATE',
        }),
      ).toBeNull();
      const inserted = await lastAudit({
        entity: 'customers',
        entityId: id,
        action: 'INSERT',
      });
      expect(inserted.after).toHaveProperty('code');
      expect(inserted.after).not.toHaveProperty('search_text');
      await prisma.base
        .$executeRaw`DELETE FROM customers WHERE id = ${id}::uuid`;
    });

    it('ACTIVE needs an owner, POOL has none; one primary contact per customer', async () => {
      expect(
        await failure(
          prisma.base
            .$executeRaw`INSERT INTO customers (id, name) VALUES (gen_random_uuid(), 'Db No Owner')`,
        ),
      ).toBe('23514');
      expect(
        await failure(
          prisma.base
            .$executeRaw`INSERT INTO customers (id, name, status, owner_id)
            VALUES (gen_random_uuid(), 'Db Owned Pool', 'POOL', ${adminId}::uuid)`,
        ),
      ).toBe('23514');
      const { id } = await insert('Db Primary');
      expect(
        await failure(
          prisma.base
            .$executeRaw`INSERT INTO customer_contacts (id, customer_id, name, is_primary) VALUES
            (gen_random_uuid(), ${id}::uuid, 'A', true), (gen_random_uuid(), ${id}::uuid, 'B', true)`,
        ),
      ).toBe('23505');
      await prisma.base
        .$executeRaw`DELETE FROM customers WHERE id = ${id}::uuid`;
    });

    it('"Lead" is the first Type', async () => {
      expect(
        (await as(salesCookie).get('/lookups/type').expect(200)).body.data[0]
          .name,
      ).toBe('Lead');
    });
  });

  describe('customer code settings', () => {
    it('GET shows the format, the next number and a preview; settings.manage only', async () => {
      const s = (
        await as(adminCookie).get('/settings/customer-code').expect(200)
      ).body.data;
      expect(s).toMatchObject({ prefix: 'CUST-', suffix: '', minDigits: 4 });
      expect(s.preview).toBe(`CUST-${String(s.nextNumber).padStart(4, '0')}`);
      expect(
        errorOf(
          await as(salesCookie).get('/settings/customer-code').expect(403),
        ),
      ).toBe('FORBIDDEN');
    });

    it('PATCH changes the format and raises the next number, never lowers it; both are logged', async () => {
      const before = (await as(adminCookie).get('/settings/customer-code')).body
        .data;
      const to = before.nextNumber + 1000;
      const s = (
        await as(adminCookie)
          .patch('/settings/customer-code', {
            prefix: 'TC/',
            suffix: '-IN',
            minDigits: 6,
            nextNumber: to,
          })
          .expect(200)
      ).body.data;
      expect(s).toEqual({
        prefix: 'TC/',
        suffix: '-IN',
        minDigits: 6,
        nextNumber: to,
        preview: `TC/${String(to).padStart(6, '0')}-IN`,
      });
      expect(
        await lastAudit({
          action: 'settings.customer_code.next_number_changed',
        }),
      ).toMatchObject({
        actorId: adminId,
        meta: { from: before.nextNumber, to },
      });
      expect(
        await lastAudit({
          entity: 'number_series',
          entityId: 'customer',
          action: 'UPDATE',
        }),
      ).toMatchObject({ actorId: adminId });
      expect(
        errorOf(
          await as(adminCookie)
            .patch('/settings/customer-code', { nextNumber: to - 1 })
            .expect(400),
        ),
      ).toBe('NEXT_NUMBER_TOO_LOW');
      expect(
        errorOf(
          await as(adminCookie)
            .patch('/settings/customer-code', { prefix: 'BAD PREFIX' })
            .expect(400),
        ),
      ).toBe('VALIDATION_ERROR');
      await as(adminCookie)
        .patch('/settings/customer-code', {
          prefix: 'CUST-',
          suffix: '',
          minDigits: 4,
        })
        .expect(200);
    });
  });
});
