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
  upload,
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

  describe('customers: create, read, edit', () => {
    it('only a name is needed: next code, type Lead, owner = creator, CREATED on the timeline, INSERT in the event log', async () => {
      const { preview } = (await as(adminCookie).get('/settings/customer-code'))
        .body.data;
      const c = await create(salesCookie, { name: '  Acme Lighting  ' });
      expect(c).toMatchObject({
        code: preview,
        name: 'Acme Lighting',
        status: 'ACTIVE',
        type: { name: 'Lead' },
        owner: { id: salesId },
        createdBy: { id: salesId },
        contacts: [],
        starred: false,
      });
      for (const internal of [
        'codeNumber',
        'nameKey',
        'searchText',
        'contactsText',
      ])
        expect(c).not.toHaveProperty(internal);
      expect(
        await prisma.base.customerEvent.findMany({
          where: { customerId: c.id },
        }),
      ).toMatchObject([{ kind: 'CREATED', actorId: salesId }]);
      expect(
        await lastAudit({
          entity: 'customers',
          entityId: c.id,
          action: 'INSERT',
        }),
      ).toMatchObject({ actorId: salesId });
    });

    it('20 parallel creates get 20 different codes', async () => {
      const made = await Promise.all(
        Array.from({ length: 20 }, (_, i) =>
          create(salesCookie, { name: `Parallel ${i}` }),
        ),
      );
      expect(new Set(made.map((c) => c.code)).size).toBe(20);
    });

    it('a format change applies to new customers only; the number grows past minDigits', async () => {
      const first = await create(salesCookie, { name: 'Before Format' });
      const { nextNumber } = (
        await as(adminCookie).get('/settings/customer-code')
      ).body.data;
      const to = nextNumber + 100_000;
      await as(adminCookie)
        .patch('/settings/customer-code', {
          prefix: 'TY',
          minDigits: 4,
          nextNumber: to,
        })
        .expect(200);
      expect((await create(salesCookie, { name: 'After Format' })).code).toBe(
        `TY${to}`,
      );
      expect(
        (await as(salesCookie).get(`/customers/${first.id}`).expect(200)).body
          .data.code,
      ).toBe(first.code);
      await as(adminCookie)
        .patch('/settings/customer-code', { prefix: 'CUST-' })
        .expect(200);
    });

    it('validates fields and dropdown references', async () => {
      expect(
        errorOf(
          await as(salesCookie).post('/customers', { name: ' ' }).expect(400),
        ),
      ).toBe('VALIDATION_ERROR');
      expect(
        errorOf(
          await as(salesCookie)
            .post('/customers', { name: 'X', countryCode: 'XX' })
            .expect(400),
        ),
      ).toBe('VALIDATION_ERROR');
      const source = await prisma.base.lookupValue.findFirst({
        where: { list: 'SOURCE' },
      });
      const res = await as(salesCookie)
        .post('/customers', { name: 'X', typeId: source.id })
        .expect(400);
      expect(errorOf(res)).toBe('INVALID_REFERENCE');
      expect(res.body.details).toEqual([
        { field: 'typeId', message: expect.any(String) },
      ]);
      expect(
        errorOf(
          await as(viewerCookie).post('/customers', { name: 'X' }).expect(403),
        ),
      ).toBe('FORBIDDEN');
    });

    it('an owner other than the creator must be an active user', async () => {
      expect(
        (await create(adminCookie, { name: 'For Sales', ownerId: salesId }))
          .owner.id,
      ).toBe(salesId);
      const nobody = '00000000-0000-4000-8000-000000000000';
      expect(
        errorOf(
          await as(adminCookie)
            .post('/customers', { name: 'X', ownerId: nobody })
            .expect(400),
        ),
      ).toBe('INVALID_REFERENCE');
    });

    it("another salesperson's customer is a 404, not a 403; an admin sees it", async () => {
      const c = await create(salesCookie, { name: 'Private Co' });
      expect(
        errorOf(await as(otherCookie).get(`/customers/${c.id}`).expect(404)),
      ).toBe('CUSTOMER_NOT_FOUND');
      expect(
        errorOf(
          await as(otherCookie)
            .patch(`/customers/${c.id}`, { city: 'Pune' })
            .expect(404),
        ),
      ).toBe('CUSTOMER_NOT_FOUND');
      await as(adminCookie).get(`/customers/${c.id}`).expect(200);
    });

    it('edits put the changed fields on the timeline, bank account masked; the event log keeps the full value', async () => {
      const c = await create(salesCookie, {
        name: 'Edit Co',
        city: 'Surat',
        bankAccount: '001122334455',
      });
      const res = await as(salesCookie)
        .patch(`/customers/${c.id}`, {
          name: 'Edit Co',
          city: 'Pune',
          bankAccount: '998877665544',
        })
        .expect(200);
      expect(res.body.data).toMatchObject({
        city: 'Pune',
        bankAccount: '998877665544',
      });
      const updated = await prisma.base.customerEvent.findFirst({
        where: { customerId: c.id, kind: 'UPDATED' },
      });
      expect(updated.meta).toEqual({
        changes: [
          { field: 'city', from: 'Surat', to: 'Pune' },
          { field: 'bankAccount', from: '••••4455', to: '••••5544' },
        ],
      });
      expect(
        await lastAudit({
          entity: 'customers',
          entityId: c.id,
          action: 'UPDATE',
        }),
      ).toMatchObject({
        actorId: salesId,
        after: { city: 'Pune', bank_account: '998877665544' },
      });
      expect(
        errorOf(
          await as(viewerCookie)
            .patch(`/customers/${c.id}`, { city: 'X' })
            .expect(403),
        ),
      ).toBe('FORBIDDEN');
    });
  });

  describe('list, search, count, stars', () => {
    let listerId: string;
    let lister: string;
    let mine: any[];

    beforeAll(async () => {
      listerId = await createUser('lister@topcity.test', roles.Salesperson!.id);
      lister = await login('lister@topcity.test', 'user-password');
      const prospect = await typeId('Prospect');
      mine = await Promise.all(
        Array.from({ length: 30 }, (_, i) =>
          create(lister, {
            name: `Lst ${String(i + 1).padStart(2, '0')}`,
            ...(i % 3 === 0 && { typeId: prospect }),
            ...(i === 6 && { phone: '+91 98765-43210' }),
          }),
        ),
      );
    });

    it('a salesperson lists only their own customers, in the documented row shape; an admin counts everyone', async () => {
      const res = await as(lister).get('/customers?limit=100').expect(200);
      expect(res.body.data).toHaveLength(30);
      expect(res.body.meta.nextCursor).toBeNull();
      expect(res.body.data.every((c: any) => c.owner.id === listerId)).toBe(
        true,
      );
      expect(res.body.data[0]).toEqual({
        id: expect.any(String),
        code: expect.any(String),
        name: expect.any(String),
        type: { id: expect.any(String), name: expect.any(String) },
        grade: null,
        countryCode: null,
        city: null,
        owner: { id: listerId, name: 'lister' },
        primaryContact: null,
        starred: false,
        status: 'ACTIVE',
        lastActivityAt: expect.any(String),
        createdAt: expect.any(String),
      });
      expect(
        (await as(adminCookie).get('/customers/count').expect(200)).body.data
          .count,
      ).toBeGreaterThan(30);
    });

    it.each(['newest', 'name', 'lastActivity'])(
      'keyset paging by %s: no duplicates, no gaps',
      async (sort) => {
        const rows: any[] = [];
        let cursor: string | null = null;
        do {
          const res: { body: any } = await as(lister)
            .get(
              `/customers?sort=${sort}&limit=7${cursor ? `&cursor=${cursor}` : ''}`,
            )
            .expect(200);
          rows.push(...res.body.data);
          cursor = res.body.meta.nextCursor;
        } while (cursor);
        expect(new Set(rows.map((r) => r.id)).size).toBe(30);
        if (sort === 'name')
          expect(rows.map((r) => r.name)).toEqual(
            mine
              .map((c) => c.name)
              .sort((x: string, y: string) => (x < y ? -1 : 1)),
          );
      },
    );

    it('search: partial code, phone fragments, digits only; LIKE wildcards are literal', async () => {
      const ids = async (q: string) =>
        (
          await as(lister)
            .get(`/customers?q=${encodeURIComponent(q)}&limit=100`)
            .expect(200)
        ).body.data.map((c: any) => c.id);
      const target = mine[6];
      expect(await ids(target.code.slice(2))).toContain(target.id);
      expect(await ids('98765')).toEqual([target.id]);
      expect(await ids('9876543210')).toEqual([target.id]);
      expect(await ids('98765 43210')).toEqual([target.id]);
      expect(await ids('lst 0')).toHaveLength(9);
      expect(await ids('%%%')).toEqual([]);
      expect(await ids('___')).toEqual([]);
      expect(errorOf(await as(lister).get('/customers?q=ab').expect(400))).toBe(
        'VALIDATION_ERROR',
      );
    });

    it('filters combine with search, and count takes the same filters', async () => {
      const prospect = await typeId('Prospect');
      expect(
        (
          await as(lister)
            .get(`/customers?q=lst&typeId=${prospect}&limit=100`)
            .expect(200)
        ).body.data,
      ).toHaveLength(10);
      expect(
        (
          await as(lister)
            .get(`/customers/count?q=lst&typeId=${prospect}`)
            .expect(200)
        ).body.data,
      ).toEqual({ count: 10 });
    });

    it('a tampered cursor is a 400', async () => {
      expect(
        errorOf(await as(lister).get('/customers?cursor=abc').expect(400)),
      ).toBe('BAD_REQUEST');
    });

    it('stars are personal and idempotent; the starred view lists them', async () => {
      const c = mine[0];
      for (let i = 0; i < 2; i++)
        expect(
          (await as(lister).put(`/customers/${c.id}/star`).expect(200)).body
            .data,
        ).toEqual({ starred: true });
      expect(
        (
          await as(lister).get('/customers?view=starred').expect(200)
        ).body.data.map((r: any) => r.id),
      ).toEqual([c.id]);
      expect(
        (await as(lister).get(`/customers/${c.id}`)).body.data.starred,
      ).toBe(true);
      expect(
        (await as(adminCookie).get(`/customers/${c.id}`)).body.data.starred,
      ).toBe(false);
      await as(lister).delete(`/customers/${c.id}/star`).expect(200);
      expect(
        (await as(lister).get('/customers?view=starred')).body.data,
      ).toEqual([]);
      expect(
        errorOf(
          await as(otherCookie).put(`/customers/${c.id}/star`).expect(404),
        ),
      ).toBe('CUSTOMER_NOT_FOUND');
    });

    it('the Recycle Box view needs customer.delete', async () => {
      expect(
        errorOf(
          await as(viewerCookie).get('/customers?view=recycled').expect(403),
        ),
      ).toBe('FORBIDDEN');
    });
  });

  describe('pool, transfer, Recycle Box, bulk, purge', () => {
    const events = (customerId: string) =>
      prisma.base.customerEvent.findMany({
        where: { customerId },
        orderBy: { id: 'asc' },
      });

    it('release: public and read-only until claimed; of two racing claims one wins', async () => {
      const c = await create(salesCookie, { name: 'Pool Co' });
      await as(salesCookie).post(`/customers/${c.id}/release`).expect(200);
      expect(
        (await as(otherCookie).get(`/customers/${c.id}`).expect(200)).body.data,
      ).toMatchObject({ status: 'POOL', owner: null });
      expect(
        (
          await as(otherCookie).get('/customers?view=pool&limit=100')
        ).body.data.map((r: any) => r.id),
      ).toContain(c.id);
      expect(
        errorOf(
          await as(salesCookie)
            .patch(`/customers/${c.id}`, { city: 'X' })
            .expect(409),
        ),
      ).toBe('INVALID_STATUS');

      const [a, b] = await Promise.all([
        as(salesCookie).post(`/customers/${c.id}/claim`),
        as(otherCookie).post(`/customers/${c.id}/claim`),
      ]);
      expect([a.status, b.status].sort((x, y) => x - y)).toEqual([200, 409]);
      expect(errorOf(a.status === 409 ? a : b)).toBe('ALREADY_CLAIMED');
      expect((a.status === 200 ? a : b).body.data).toMatchObject({
        status: 'ACTIVE',
      });
      const timeline = await events(c.id);
      expect(timeline.map((e: any) => e.kind)).toEqual([
        'CREATED',
        'RELEASED',
        'CLAIMED',
      ]);
      expect(timeline[1].meta).toEqual({ fromOwnerId: salesId });
    });

    it('transfer: to an active user, on the timeline; the old owner loses sight', async () => {
      const c = await create(salesCookie, { name: 'Transfer Co' });
      await as(salesCookie)
        .post(`/customers/${c.id}/transfer`, { ownerId: otherId })
        .expect(200);
      expect(
        (await as(otherCookie).get(`/customers/${c.id}`).expect(200)).body.data
          .owner.id,
      ).toBe(otherId);
      await as(salesCookie).get(`/customers/${c.id}`).expect(404);
      expect((await events(c.id)).at(-1)).toMatchObject({
        kind: 'OWNER_CHANGED',
        actorId: salesId,
        meta: { fromOwnerId: salesId, toOwnerId: otherId },
      });
      const nobody = '00000000-0000-4000-8000-000000000000';
      expect(
        errorOf(
          await as(otherCookie)
            .post(`/customers/${c.id}/transfer`, { ownerId: nobody })
            .expect(400),
        ),
      ).toBe('INVALID_REFERENCE');
      expect(
        errorOf(
          await as(viewerCookie)
            .post(`/customers/${c.id}/transfer`, { ownerId: salesId })
            .expect(403),
        ),
      ).toBe('FORBIDDEN');
    });

    it('Recycle Box: delete moves it there; restore gives it back to its owner or, if they left, to the pool', async () => {
      const c = await create(salesCookie, { name: 'Recycle Co' });
      expect(
        errorOf(await as(salesCookie).delete(`/customers/${c.id}`).expect(403)),
      ).toBe('FORBIDDEN');
      await as(adminCookie).delete(`/customers/${c.id}`).expect(200);
      await as(salesCookie).get(`/customers/${c.id}`).expect(404);
      expect(
        (
          await as(adminCookie).get('/customers?view=recycled&limit=100')
        ).body.data.map((r: any) => r.id),
      ).toContain(c.id);
      await as(adminCookie).post(`/customers/${c.id}/restore`).expect(200);
      expect(
        (await as(salesCookie).get(`/customers/${c.id}`).expect(200)).body.data,
      ).toMatchObject({ status: 'ACTIVE', owner: { id: salesId } });

      const leaverId = await createUser(
        'leaver@topcity.test',
        roles.Salesperson!.id,
      );
      const d = await create(adminCookie, {
        name: 'Leaver Co',
        ownerId: leaverId,
      });
      await as(adminCookie).delete(`/customers/${d.id}`).expect(200);
      await prisma.base.user.update({
        where: { id: leaverId },
        data: { status: 'DISABLED' },
      });
      await as(adminCookie).post(`/customers/${d.id}/restore`).expect(200);
      expect(
        (await as(adminCookie).get(`/customers/${d.id}`)).body.data,
      ).toMatchObject({ status: 'POOL', owner: null });
      expect((await events(d.id)).map((e: any) => [e.kind, e.meta])).toEqual([
        ['CREATED', null],
        ['RECYCLED', null],
        ['RESTORED', { to: 'POOL' }],
      ]);
      expect(
        errorOf(
          await as(adminCookie).post(`/customers/${d.id}/restore`).expect(409),
        ),
      ).toBe('INVALID_STATUS');
    });

    it('delete forever: Recycle Box only, data scope ALL only', async () => {
      await createUser('manager@topcity.test', roles.Manager!.id);
      const manager = await login('manager@topcity.test', 'user-password');
      const c = await create(manager, { name: 'Forever Co' });
      expect(
        errorOf(
          await as(adminCookie)
            .delete(`/customers/${c.id}/permanent`)
            .expect(409),
        ),
      ).toBe('INVALID_STATUS');
      await as(manager).delete(`/customers/${c.id}`).expect(200);
      expect(
        errorOf(
          await as(manager).delete(`/customers/${c.id}/permanent`).expect(403),
        ),
      ).toBe('FORBIDDEN');
      await as(adminCookie).delete(`/customers/${c.id}/permanent`).expect(200);
      expect(
        await prisma.base.customer.findUnique({ where: { id: c.id } }),
      ).toBeNull();
      expect(
        await prisma.base.customerEvent.count({ where: { customerId: c.id } }),
      ).toBe(0);
    });

    it('bulk: out-of-scope and wrong-status ids are skipped; each action keeps its permission', async () => {
      const a = await create(salesCookie, { name: 'Bulk A' });
      const b = await create(salesCookie, { name: 'Bulk B' });
      const theirs = await create(otherCookie, { name: 'Bulk C' });
      const bulk = (cookie: string, body: object) =>
        as(cookie).post('/customers/bulk', body);
      expect(
        (
          await bulk(salesCookie, {
            action: 'release',
            ids: [a.id, b.id, theirs.id],
          }).expect(200)
        ).body.data,
      ).toEqual({ done: 2, skipped: 1 });
      expect(
        (
          await bulk(salesCookie, { action: 'release', ids: [a.id] }).expect(
            200,
          )
        ).body.data,
      ).toEqual({ done: 0, skipped: 1 });
      expect(
        errorOf(
          await bulk(salesCookie, {
            action: 'recycle',
            ids: [theirs.id],
          }).expect(403),
        ),
      ).toBe('FORBIDDEN');
      expect(
        errorOf(
          await bulk(adminCookie, {
            action: 'transfer',
            ids: [theirs.id],
          }).expect(400),
        ),
      ).toBe('VALIDATION_ERROR');
      expect(
        (
          await bulk(adminCookie, {
            action: 'transfer',
            ids: [theirs.id],
            ownerId: salesId,
          }).expect(200)
        ).body.data,
      ).toEqual({ done: 1, skipped: 0 });
    });

    it('the daily purge deletes Recycle Box customers past the retention, nothing else', async () => {
      const { CustomerPurgeJob } =
        await import('../src/customers/customer-purge.job.js');
      const job = app.get(CustomerPurgeJob);
      const old = await create(adminCookie, { name: 'Purge Old' });
      const recent = await create(adminCookie, { name: 'Purge Recent' });
      await as(adminCookie)
        .post('/customers/bulk', {
          action: 'recycle',
          ids: [old.id, recent.id],
        })
        .expect(200);
      await prisma.base
        .$executeRaw`UPDATE customers SET status_changed_at = now() - interval '31 days' WHERE id = ${old.id}::uuid`;
      await as(adminCookie)
        .patch('/settings', { recycleRetentionDays: 60 })
        .expect(200);
      expect(await job.run()).toBe(0);
      await as(adminCookie)
        .patch('/settings', { recycleRetentionDays: 30 })
        .expect(200);
      expect(await job.run()).toBe(1);
      expect(
        await prisma.base.customer.findUnique({ where: { id: old.id } }),
      ).toBeNull();
      expect(
        await prisma.base.customer.findUnique({ where: { id: recent.id } }),
      ).not.toBeNull();
      expect(
        await lastAudit({
          entity: 'customers',
          entityId: old.id,
          action: 'DELETE',
        }),
      ).toMatchObject({ actorType: 'SYSTEM' });
    });
  });

  describe('contacts and timeline', () => {
    let c: any;
    beforeAll(async () => {
      c = await create(salesCookie, { name: 'Contacts Co' });
    });
    const contacts = async () =>
      (await as(salesCookie).get(`/customers/${c.id}/contacts`).expect(200))
        .body.data;
    const add = async (body: object) =>
      (
        await as(salesCookie)
          .post(`/customers/${c.id}/contacts`, body)
          .expect(201)
      ).body.data;
    const shape = async () =>
      (await contacts()).map((x: any) => [x.name, x.isPrimary]);

    it('the first contact is primary; choosing another moves it; deleting the primary promotes the oldest', async () => {
      const asha = await add({ name: 'Asha', email: 'Asha@Contacts.test' });
      expect(asha).toMatchObject({
        isPrimary: true,
        email: 'asha@contacts.test',
      });
      const ravi = await add({ name: 'Ravi', phone: '+91 90000 00001' });
      expect(ravi.isPrimary).toBe(false);
      await add({ name: 'Meera', isPrimary: true });
      expect(await shape()).toEqual([
        ['Meera', true],
        ['Asha', false],
        ['Ravi', false],
      ]);
      await as(salesCookie)
        .patch(`/customers/${c.id}/contacts/${ravi.id}`, {
          isPrimary: true,
          title: 'Buyer',
        })
        .expect(200);
      expect((await contacts())[0]).toMatchObject({
        name: 'Ravi',
        title: 'Buyer',
        isPrimary: true,
      });
      await as(salesCookie)
        .delete(`/customers/${c.id}/contacts/${ravi.id}`)
        .expect(200);
      expect(await shape()).toEqual([
        ['Asha', true],
        ['Meera', false],
      ]);

      const row = (
        await as(salesCookie).get('/customers?q=contacts co').expect(200)
      ).body.data.find((r: any) => r.id === c.id);
      expect(row.primaryContact).toEqual({ name: 'Asha' });
      expect(
        errorOf(
          await as(salesCookie)
            .post(`/customers/${c.id}/contacts`, { name: 'Bad', email: 'nope' })
            .expect(400),
        ),
      ).toBe('VALIDATION_ERROR');
      expect(
        errorOf(
          await as(salesCookie)
            .patch(`/customers/${c.id}/contacts/${asha.id}`, {
              isPrimary: false,
            })
            .expect(400),
        ),
      ).toBe('VALIDATION_ERROR');
      expect(
        errorOf(
          await as(otherCookie).get(`/customers/${c.id}/contacts`).expect(404),
        ),
      ).toBe('CUSTOMER_NOT_FOUND');
      const contactEvents = await prisma.base.customerEvent.findMany({
        where: { customerId: c.id, kind: 'UPDATED' },
        orderBy: { id: 'asc' },
      });
      expect(contactEvents[0].meta).toEqual({
        contact: { action: 'added', name: 'Asha' },
      });
      expect(contactEvents.at(-1).meta).toEqual({
        contact: { action: 'removed', name: 'Ravi' },
      });
    });

    it('search finds a customer by a contact name or email', async () => {
      const ids = async (q: string) =>
        (
          await as(salesCookie)
            .get(`/customers?q=${encodeURIComponent(q)}`)
            .expect(200)
        ).body.data.map((r: any) => r.id);
      expect(await ids('asha@contacts')).toEqual([c.id]);
      expect(await ids('meera')).toContain(c.id);
    });

    it('notes: added with customer.update; only the author edits or deletes; system events are not notes', async () => {
      const before = (await as(salesCookie).get(`/customers/${c.id}`)).body.data
        .lastActivityAt;
      const note = (
        await as(salesCookie)
          .post(`/customers/${c.id}/notes`, {
            kind: 'CALL',
            body: 'Asked for a quote',
          })
          .expect(201)
      ).body.data;
      expect(note).toMatchObject({
        id: expect.any(String),
        kind: 'CALL',
        body: 'Asked for a quote',
        actor: { id: salesId },
      });
      expect(
        (await as(salesCookie).get(`/customers/${c.id}`)).body.data
          .lastActivityAt > before,
      ).toBe(true);
      expect(
        errorOf(
          await as(adminCookie)
            .patch(`/customers/${c.id}/notes/${note.id}`, { body: 'x' })
            .expect(403),
        ),
      ).toBe('FORBIDDEN');
      expect(
        (
          await as(salesCookie)
            .patch(`/customers/${c.id}/notes/${note.id}`, {
              body: 'Sent the quote',
            })
            .expect(200)
        ).body.data.body,
      ).toBe('Sent the quote');
      const created = await prisma.base.customerEvent.findFirst({
        where: { customerId: c.id, kind: 'CREATED' },
      });
      expect(
        errorOf(
          await as(salesCookie)
            .patch(`/customers/${c.id}/notes/${created.id}`, { body: 'x' })
            .expect(404),
        ),
      ).toBe('NOTE_NOT_FOUND');
      const tomorrow = new Date(Date.now() + 86_400_000).toISOString();
      expect(
        errorOf(
          await as(salesCookie)
            .post(`/customers/${c.id}/notes`, {
              kind: 'NOTE',
              body: 'x',
              at: tomorrow,
            })
            .expect(400),
        ),
      ).toBe('VALIDATION_ERROR');
      await as(salesCookie)
        .delete(`/customers/${c.id}/notes/${note.id}`)
        .expect(200);
      expect(
        await prisma.base.customerEvent.findUnique({
          where: { id: BigInt(note.id) },
        }),
      ).toBeNull();
    });

    it('the timeline pages newest first', async () => {
      for (const body of ['one', 'two', 'three'])
        await as(salesCookie)
          .post(`/customers/${c.id}/notes`, { kind: 'NOTE', body })
          .expect(201);
      const all: any[] = [];
      let cursor: string | null = null;
      do {
        const res: { body: any } = await as(salesCookie)
          .get(
            `/customers/${c.id}/events?limit=2${cursor ? `&cursor=${cursor}` : ''}`,
          )
          .expect(200);
        all.push(...res.body.data);
        cursor = res.body.meta.nextCursor;
      } while (cursor);
      expect(all.slice(0, 3).map((e) => e.body)).toEqual([
        'three',
        'two',
        'one',
      ]);
      expect(all.at(-1).kind).toBe('CREATED');
      expect(new Set(all.map((e) => e.id)).size).toBe(all.length);
    });
  });

  describe('CSV import', () => {
    const count = async (q: string) =>
      (await as(adminCookie).get(`/customers/count?q=${encodeURIComponent(q)}`))
        .body.data.count;

    it('a dry run reports every bad row; the real import of that file writes nothing', async () => {
      const csv =
        'name,email,type\nImpbad Ok,ok@imp.test,\nImpbad Email,not-an-email,\nImpbad Type,,Nonexistent\n,nobody@imp.test,\n';
      const dry = (
        await upload(adminCookie, '/customers/import?dryRun=true', csv).expect(
          200,
        )
      ).body.data;
      expect(dry).toMatchObject({ rows: 4, valid: 1 });
      expect(dry.errors.map((e: any) => [e.row, e.field])).toEqual([
        [3, 'email'],
        [4, 'type'],
        [5, 'name'],
      ]);
      const res = await upload(adminCookie, '/customers/import', csv).expect(
        400,
      );
      expect(errorOf(res)).toBe('IMPORT_INVALID');
      expect(res.body.details).toContainEqual(
        expect.objectContaining({ row: 3, field: 'email' }),
      );
      expect(await count('impbad')).toBe(0);
    });

    it('imports with codes in file order, contacts, owners, IMPORTED events and one event-log entry', async () => {
      const { nextNumber } = (
        await as(adminCookie).get('/settings/customer-code')
      ).body.data;
      const csv = [
        'Name,Email,Phone,Province,Country,Type,Source,Contact Name,Contact Email,Owner Email',
        'Imp Alpha,alpha@imp.test,+91 11111 11111,Gujarat,India,Prospect,Website,Asha,asha@imp.test,',
        '"Imp Beta, Ltd",,,,IN,,,,,other@topcity.test',
        'Imp Gamma,,,,,,,,,',
      ].join('\r\n');
      expect(
        (
          await upload(
            adminCookie,
            '/customers/import',
            csv,
            'leads.csv',
          ).expect(200)
        ).body.data,
      ).toEqual({ imported: 3 });
      const rows = await prisma.base.customer.findMany({
        where: { name: { startsWith: 'Imp ' } },
        orderBy: { codeNumber: 'asc' },
        include: { type: true, source: true, contacts: true },
      });
      expect(rows.map((r: any) => r.name)).toEqual([
        'Imp Alpha',
        'Imp Beta, Ltd',
        'Imp Gamma',
      ]);
      // nextNumber is past 100,000 by now (Task 3), so no padding.
      expect(rows.map((r: any) => r.code)).toEqual(
        [0, 1, 2].map((i) => `CUST-${nextNumber + i}`),
      );
      expect(rows[0]).toMatchObject({
        state: 'Gujarat',
        countryCode: 'IN',
        phone: '+91 11111 11111',
        type: { name: 'Prospect' },
        source: { name: 'Website' },
        ownerId: adminId,
      });
      expect(rows[0].contacts).toMatchObject([
        { name: 'Asha', email: 'asha@imp.test', isPrimary: true },
      ]);
      expect(rows[1]).toMatchObject({ countryCode: 'IN', ownerId: otherId });
      expect(rows[2]).toMatchObject({ type: { name: 'Lead' }, contacts: [] });
      const ids = rows.map((r: any) => r.id);
      expect(
        await prisma.base.customerEvent.count({
          where: { customerId: { in: ids }, kind: 'IMPORTED' },
        }),
      ).toBe(3);
      expect(await lastAudit({ action: 'customer.imported' })).toMatchObject({
        actorId: adminId,
        meta: { rows: 3, fileName: 'leads.csv' },
      });
    });

    it("imports the old CRM's sample format", async () => {
      const csv = [
        'name,email,phone,company,address,city,province,country,postal_code,fax,bank_name,bank_account,website,contact_person_name,contact_person_email,contact_person_phone,notes,status',
        'Old Lumen Traders,lumen@old.test,+91 22222 22222,Lumen Pvt Ltd,12 MG Road,Surat,Gujarat,India,395007,,HDFC,001122334455,www.lumen.test,Ravi Patel,ravi@lumen.test,+91 33333 33333,From the old CRM,Lead',
        ',,,Old Only Company,,,,,,,,,,,,,,Customer',
      ].join('\n');
      expect(
        (await upload(adminCookie, '/customers/import', csv).expect(200)).body
          .data,
      ).toEqual({ imported: 2 });
      const lumen = await prisma.base.customer.findFirst({
        where: { name: 'Old Lumen Traders' },
        include: { type: true, contacts: true },
      });
      expect(lumen).toMatchObject({
        city: 'Surat',
        state: 'Gujarat',
        countryCode: 'IN',
        postalCode: '395007',
        bankName: 'HDFC',
        website: 'www.lumen.test',
        notes: 'From the old CRM',
        type: { name: 'Lead' },
      });
      expect(lumen.contacts).toMatchObject([
        { name: 'Ravi Patel', phone: '+91 33333 33333', isPrimary: true },
      ]);
      expect(
        await prisma.base.customer.findFirst({
          where: { name: 'Old Only Company' },
          include: { type: true },
        }),
      ).toMatchObject({
        type: { name: 'Customer' },
      });
    });

    it('needs a file with a name column, customer.import, and at most 10 MB', async () => {
      expect(
        errorOf(await as(adminCookie).post('/customers/import').expect(400)),
      ).toBe('BAD_REQUEST');
      expect(
        errorOf(
          await upload(
            adminCookie,
            '/customers/import',
            'email\na@b.test\n',
          ).expect(400),
        ),
      ).toBe('IMPORT_INVALID');
      expect(
        errorOf(
          await upload(salesCookie, '/customers/import', 'name\nX\n').expect(
            403,
          ),
        ),
      ).toBe('FORBIDDEN');
      const big = `name\n${'x'.repeat(10 * 1024 * 1024)}\n`;
      expect(
        errorOf(
          await upload(adminCookie, '/customers/import', big).expect(413),
        ),
      ).toBe('PAYLOAD_TOO_LARGE');
    });
  });

  describe('CSV export', () => {
    it('streams CSV in scope with the injection guard, is logged, and re-imports to the same values', async () => {
      await create(adminCookie, {
        name: '=SUM(1+1) Zexport',
        phone: '+1 555 0100',
      });
      await create(adminCookie, {
        name: 'Zexport Plain, Inc',
        notes: 'line one\nline two',
      });
      const res = await as(adminCookie)
        .get('/customers/export?q=zexport')
        .expect(200);
      expect(res.headers['content-type']).toMatch(/^text\/csv/);
      expect(res.headers['content-disposition']).toMatch(
        /^attachment; filename="customers-\d{4}-\d{2}-\d{2}\.csv"$/,
      );
      expect(res.text.startsWith('\uFEFFcode,name,email,')).toBe(true);
      expect(res.text).toContain(",'=SUM(1+1) Zexport,");
      expect(res.text).toContain(",'+1 555 0100,");
      expect(res.text).toContain(',"Zexport Plain, Inc",');
      expect(res.text).toContain('"line one\nline two"');
      expect(await lastAudit({ action: 'customer.exported' })).toMatchObject({
        actorId: adminId,
        meta: { rows: 2, filters: { q: 'zexport' } },
      });

      expect(
        (await upload(adminCookie, '/customers/import', res.text).expect(200))
          .body.data,
      ).toEqual({ imported: 2 });
      const names = (
        await prisma.base.customer.findMany({
          where: { name: { contains: 'Zexport' } },
        })
      ).map((c: any) => c.name);
      expect(
        names.filter((n: string) => n === '=SUM(1+1) Zexport'),
      ).toHaveLength(2);
      expect(
        names.filter((n: string) => n === 'Zexport Plain, Inc'),
      ).toHaveLength(2);
    });

    it('needs customer.export; a manager exports only their own scope', async () => {
      expect(
        errorOf(await as(salesCookie).get('/customers/export').expect(403)),
      ).toBe('FORBIDDEN');
      const manager = await login('manager@topcity.test', 'user-password');
      // The manager has no department, so their scope falls back to their own customers: none left.
      expect(
        (await as(manager).get('/customers/export').expect(200)).text
          .trim()
          .split('\r\n'),
      ).toHaveLength(1);
    });
  });
});
