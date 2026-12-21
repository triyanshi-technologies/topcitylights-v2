/** Phase 4 e2e: products, customer ↔ products, images in Google Drive. Google is stubbed (DriveClient). */
import type { INestApplication } from '@nestjs/common';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { DriveClient, DriveHttpError } from '../src/drive/drive.client.js';
import { as, createUser, errorOf, lastAudit, login, startApp, TEST_DB, WEB } from './harness.js';

const image = (w: number, h: number) => sharp({ create: { width: w, height: h, channels: 3, background: '#e07a28' } });
const PNG = await image(64, 48).png().toBuffer();
const JPEG = await image(3000, 1500).jpeg().toBuffer();
const GIF = await image(32, 32).gif().toBuffer();
/** What Drive "stores": the bytes download() hands back. */
const STORED = Buffer.from('webp-bytes-from-drive');

describe.skipIf(!TEST_DB)('Phase 4 (e2e)', () => {
  let app: INestApplication;
  let prisma: any;
  let roles: Record<string, { id: string }>;
  let adminId: string;
  let adminCookie: string;
  let salesCookie: string;
  let otherCookie: string;
  let viewerCookie: string;
  let fileN = 0;
  const drive = {
    exchangeCode: vi.spyOn(DriveClient.prototype, 'exchangeCode').mockResolvedValue({
      accessToken: 'access-1',
      expiresIn: 3600,
      refreshToken: 'refresh-token-1',
      email: 'drive@topcity.test',
    }),
    refresh: vi.spyOn(DriveClient.prototype, 'refresh').mockResolvedValue({ accessToken: 'access-2', expiresIn: 3600 }),
    createFolder: vi.spyOn(DriveClient.prototype, 'createFolder').mockResolvedValue({ id: 'folder-1' }),
    upload: vi.spyOn(DriveClient.prototype, 'upload').mockImplementation(async () => `file-${++fileN}`),
    download: vi.spyOn(DriveClient.prototype, 'download').mockImplementation(async () => new Response(STORED)),
    remove: vi.spyOn(DriveClient.prototype, 'remove').mockResolvedValue(undefined),
    revoke: vi.spyOn(DriveClient.prototype, 'revoke').mockResolvedValue(undefined),
  };

  beforeAll(async () => {
    ({ app, prisma, roles, adminId, adminCookie } = await startApp({
      GOOGLE_CLIENT_ID: 'test-client.apps.googleusercontent.com',
      GOOGLE_CLIENT_SECRET: 'test-secret',
    }));
    await createUser('sales@topcity.test', roles.Salesperson!.id);
    await createUser('other@topcity.test', roles.Salesperson!.id);
    await createUser('viewer@topcity.test', roles.Viewer!.id);
    salesCookie = await login('sales@topcity.test', 'user-password');
    otherCookie = await login('other@topcity.test', 'user-password');
    viewerCookie = await login('viewer@topcity.test', 'user-password');
  });
  afterAll(async () => {
    vi.restoreAllMocks();
    await app?.close();
  });

  const create = async (body: object) => (await as(adminCookie).post('/products', body).expect(201)).body.data;
  const putImage = (cookie: string, id: string, bytes: Buffer, name = 'photo.png') =>
    request(app.getHttpServer())
      .put(`/products/${id}/image`)
      .set('Cookie', cookie)
      .set('Origin', WEB)
      .attach('file', bytes, name);
  /** Runs the OAuth round trip as the admin and returns where the browser was sent. */
  const connectDrive = async () => {
    const { url } = (await as(adminCookie).get('/settings/drive/connect').expect(200)).body.data;
    const state = new URL(url).searchParams.get('state')!;
    const res = await as(adminCookie).get(`/settings/drive/callback?code=auth-code&state=${encodeURIComponent(state)}`).expect(302);
    return res.headers.location as string;
  };

  describe('catalog', () => {
    it('product.manage creates; everyone else reads only', async () => {
      expect(errorOf(await as(salesCookie).post('/products', { name: 'X', sku: 'X-1' }).expect(403))).toBe('FORBIDDEN');
      const p = await create({ name: '  LED Panel 60x60 ', sku: 'LP-60', description: 'Warm white' });
      expect(p).toMatchObject({ name: 'LED Panel 60x60', sku: 'LP-60', isActive: true, imageUrl: null });
      expect(p).not.toHaveProperty('imageFileId');
      expect((await as(viewerCookie).get(`/products/${p.id}`).expect(200)).body.data.id).toBe(p.id);
      expect(errorOf(await as(salesCookie).patch(`/products/${p.id}`, { name: 'Y' }).expect(403))).toBe('FORBIDDEN');
      expect(await lastAudit({ entity: 'products', entityId: p.id })).toMatchObject({ action: 'INSERT', actorId: adminId });
    });

    it('SKU is unique ignoring case; name and SKU are required', async () => {
      expect(errorOf(await as(adminCookie).post('/products', { name: 'Dup', sku: 'lp-60' }).expect(409))).toBe('ALREADY_EXISTS');
      const res = await as(adminCookie).post('/products', { name: ' ', sku: '' }).expect(400);
      expect(res.body.details.map((d: any) => d.field).sort()).toEqual(['name', 'sku']);
    });

    it('lists by name with search, active filter and keyset paging', async () => {
      await create({ name: 'Bulb 9W', sku: 'BLB-9' });
      const off = await create({ name: 'Bulb 12W', sku: 'BLB-12' });
      await as(adminCookie).patch(`/products/${off.id}`, { isActive: false }).expect(200);

      const bulbs = (await as(salesCookie).get('/products?q=blb').expect(200)).body.data;
      expect(bulbs.map((p: any) => p.name)).toEqual(['Bulb 12W', 'Bulb 9W']);
      const active = (await as(salesCookie).get('/products?q=bulb&active=true').expect(200)).body.data;
      expect(active.map((p: any) => p.sku)).toEqual(['BLB-9']);

      const names: string[] = [];
      let cursor: string | null = null;
      do {
        const res: any = await as(salesCookie).get(`/products?limit=1${cursor ? `&cursor=${cursor}` : ''}`).expect(200);
        names.push(...res.body.data.map((p: any) => p.name));
        cursor = res.body.meta.nextCursor;
      } while (cursor);
      expect(names).toEqual(['Bulb 12W', 'Bulb 9W', 'LED Panel 60x60']);
      expect(errorOf(await as(salesCookie).get('/products?cursor=bad').expect(400))).toBe('BAD_REQUEST');
      // LIKE wildcards are plain characters in a search.
      expect((await as(salesCookie).get('/products?q=%25').expect(200)).body.data).toEqual([]);
      expect((await as(salesCookie).get('/products?q=B_lb').expect(200)).body.data).toEqual([]);
    });

    it('search uses the trigram indexes', async () => {
      const plan = await prisma.base.$transaction(async (tx: any) => {
        await tx.$executeRaw`SET LOCAL enable_seqscan = off`;
        return tx.$queryRaw`EXPLAIN SELECT id FROM products WHERE name ILIKE '%panel%' OR sku ILIKE '%panel%'`;
      });
      const text = plan.map((r: any) => r['QUERY PLAN']).join('\n');
      expect(text).toContain('products_name_trgm_idx');
      expect(text).toContain('products_sku_trgm_idx');
    });

    it('unknown ids are 404', async () => {
      const id = '00000000-0000-4000-8000-000000000000';
      expect(errorOf(await as(adminCookie).get(`/products/${id}`).expect(404))).toBe('PRODUCT_NOT_FOUND');
      expect(errorOf(await as(adminCookie).patch(`/products/${id}`, { name: 'x' }).expect(404))).toBe('PRODUCT_NOT_FOUND');
    });
  });

  describe('Google Drive connection', () => {
    it('is admin-only and starts disconnected', async () => {
      expect(errorOf(await as(salesCookie).get('/settings/drive').expect(403))).toBe('FORBIDDEN');
      expect((await as(adminCookie).get('/settings/drive').expect(200)).body.data).toEqual({ connected: false });
    });

    it('uploading before connecting is a 409', async () => {
      const p = await create({ name: 'Early', sku: 'EARLY' });
      expect(errorOf(await putImage(adminCookie, p.id, PNG).expect(409))).toBe('DRIVE_NOT_CONNECTED');
      expect(drive.upload).not.toHaveBeenCalled();
    });

    it('the consent URL asks for drive.file, offline, with a signed state', async () => {
      const { url } = (await as(adminCookie).get('/settings/drive/connect').expect(200)).body.data;
      const u = new URL(url);
      expect(u.origin).toBe('https://accounts.google.com');
      expect(u.searchParams.get('scope')).toContain('https://www.googleapis.com/auth/drive.file');
      expect(u.searchParams.get('access_type')).toBe('offline');
      expect(u.searchParams.get('redirect_uri')).toBe('http://localhost:3000/settings/drive/callback');
      expect(u.searchParams.get('state')).toMatch(/^\d+\./);
    });

    it("a forged state, or another admin's, is refused", async () => {
      const res = await as(adminCookie).get('/settings/drive/callback?code=c&state=123.forged').expect(302);
      expect(res.headers.location).toBe(`${WEB}/settings/drive?error=state`);
      expect(drive.exchangeCode).not.toHaveBeenCalled();
      // A Salesperson can't even reach the callback.
      await as(salesCookie).get('/settings/drive/callback?code=c&state=x').expect(403);
    });

    it('a denied consent comes back as error=denied', async () => {
      const { url } = (await as(adminCookie).get('/settings/drive/connect').expect(200)).body.data;
      const state = new URL(url).searchParams.get('state')!;
      const res = await as(adminCookie).get(`/settings/drive/callback?error=access_denied&state=${encodeURIComponent(state)}`).expect(302);
      expect(res.headers.location).toBe(`${WEB}/settings/drive?error=denied`);
    });

    it('connecting stores the encrypted refresh token, redacted in the event log', async () => {
      expect(await connectDrive()).toBe(`${WEB}/settings/drive?connected=1`);
      expect(drive.exchangeCode).toHaveBeenCalledWith('auth-code', 'http://localhost:3000/settings/drive/callback');
      expect(drive.createFolder).toHaveBeenCalledWith('access-1', 'TopCity CRM Products');
      const row = await prisma.base.driveConnection.findUnique({ where: { id: 1 } });
      expect(row).toMatchObject({ email: 'drive@topcity.test', folderId: 'folder-1', connectedById: adminId });
      expect(row.secret).not.toContain('refresh-token-1');
      const audit = await lastAudit({ entity: 'drive_connection' });
      expect(JSON.stringify(audit.after)).not.toContain(row.secret);
      expect((await as(adminCookie).get('/settings/drive').expect(200)).body.data).toMatchObject({
        connected: true,
        email: 'drive@topcity.test',
        connectedBy: { id: adminId },
      });
    });
    it('storage can move to a Shared Drive the account can write to, and back', async () => {
      const SD = '0ABCdefGhIjKlMnOpQ';
      const put = (cookie: string, sharedDrive: string | null) =>
        as(cookie).put('/settings/drive/storage', { sharedDrive });
      expect(errorOf(await put(salesCookie, SD).expect(403))).toBe('FORBIDDEN');
      expect(errorOf(await put(adminCookie, 'not a drive!').expect(400))).toBe('VALIDATION_ERROR');

      // No access (Google answers 404): a clear 400, nothing changes.
      drive.createFolder.mockRejectedValueOnce(new DriveHttpError(404));
      expect(errorOf(await put(adminCookie, SD).expect(400))).toBe('INVALID_REFERENCE');
      // An ordinary folder id is not a Shared Drive: the probe folder is trashed again.
      drive.createFolder.mockResolvedValueOnce({ id: 'probe-folder' });
      expect(errorOf(await put(adminCookie, 'https://drive.google.com/drive/folders/1aBcDeFgHiJkLmNoP').expect(400))).toBe('INVALID_REFERENCE');
      expect(drive.remove).toHaveBeenLastCalledWith('access-2', 'probe-folder');
      expect(await prisma.base.driveConnection.findUnique({ where: { id: 1 } })).toMatchObject({ folderId: 'folder-1', sharedDriveId: null });

      drive.createFolder.mockResolvedValueOnce({ id: 'folder-sd', driveId: SD });
      const res = await put(adminCookie, `https://drive.google.com/drive/u/0/folders/${SD}`).expect(200);
      expect(drive.createFolder).toHaveBeenLastCalledWith('access-2', 'TopCity CRM Products', SD);
      expect(res.body.data.storage).toEqual({ type: 'shared_drive', sharedDriveId: SD });
      expect(await prisma.base.driveConnection.findUnique({ where: { id: 1 } })).toMatchObject({ folderId: 'folder-sd', sharedDriveId: SD });

      // Back to My Drive (the image tests below expect folder-1).
      expect((await put(adminCookie, null).expect(200)).body.data.storage).toEqual({ type: 'my_drive' });
      expect(drive.createFolder).toHaveBeenLastCalledWith('access-2', 'TopCity CRM Products', undefined);
      drive.remove.mockClear();
    });
  });

  describe('product image', () => {
    let id: string;
    beforeAll(async () => {
      id = (await create({ name: 'Downlight', sku: 'DL-1' })).id;
    });

    it('needs product.manage and a real image in an accepted format', async () => {
      expect(errorOf(await putImage(salesCookie, id, PNG).expect(403))).toBe('FORBIDDEN');
      const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
      expect(errorOf(await putImage(adminCookie, id, svg, 'fake.png').expect(415))).toBe('UNSUPPORTED_MEDIA_TYPE');
      expect(errorOf(await putImage(adminCookie, id, Buffer.alloc(20 * 1024 * 1024 + 1)).expect(413))).toBe('PAYLOAD_TOO_LARGE');
      expect(drive.upload).not.toHaveBeenCalled();
    });

    it('uploads to the Drive folder and serves the bytes back through the API', async () => {
      const p = (await putImage(adminCookie, id, PNG).expect(200)).body.data;
      expect(drive.refresh).toHaveBeenCalledWith('refresh-token-1');
      expect(drive.upload).toHaveBeenCalledWith('access-2', 'folder-1', expect.stringMatching(/^DL-1-\d+\.webp$/), 'image/webp', expect.any(Buffer));
      const sent = await sharp(drive.upload.mock.calls[0]![4]).metadata();
      expect(sent).toMatchObject({ format: 'webp', width: 64, height: 48 });
      expect(p.imageUrl).toBe(`/products/${id}/image?v=file-1`);

      const img = await as(viewerCookie).get(p.imageUrl).buffer(true).expect(200);
      expect(img.headers['content-type']).toBe('image/webp');
      expect(img.headers['x-content-type-options']).toBe('nosniff');
      expect(Buffer.from(img.body).equals(STORED)).toBe(true);
      expect(drive.download).toHaveBeenCalledWith('access-2', 'file-1');
      expect(drive.refresh).toHaveBeenCalledTimes(1); // the access token is cached
    });

    it('replacing removes the old Drive file; clearing removes the current one', async () => {
      const p = (await putImage(adminCookie, id, JPEG, 'x.jpg').expect(200)).body.data;
      expect(p.imageUrl).toBe(`/products/${id}/image?v=file-2`);
      // A 3000x1500 photo is stored at most 2048px wide.
      expect(await sharp(drive.upload.mock.calls.at(-1)![4]).metadata()).toMatchObject({ format: 'webp', width: 2048, height: 1024 });
      expect(drive.remove).toHaveBeenLastCalledWith('access-2', 'file-1');
      expect((await as(adminCookie).delete(`/products/${id}/image`).expect(200)).body.data.imageUrl).toBeNull();
      expect(drive.remove).toHaveBeenLastCalledWith('access-2', 'file-2');
      expect(errorOf(await as(adminCookie).get(`/products/${id}/image`).expect(404))).toBe('NOT_FOUND');
    });

    it('other formats are stored as WebP too', async () => {
      await putImage(adminCookie, id, GIF, 'logo.gif').expect(200);
      expect(drive.upload.mock.calls.at(-1)![3]).toBe('image/webp');
      expect((await sharp(drive.upload.mock.calls.at(-1)![4]).metadata()).format).toBe('webp');
    });

    it('a revoked grant asks for a reconnect', async () => {
      // Force a refresh: a new connection row (new secret) invalidates the cached token.
      expect(await connectDrive()).toContain('connected=1');
      const { DriveGrantRevoked } = await import('../src/drive/drive.client.js');
      drive.refresh.mockRejectedValueOnce(new DriveGrantRevoked());
      const res = await putImage(adminCookie, id, PNG).expect(409);
      expect(res.body).toMatchObject({ errorCode: 'DRIVE_NOT_CONNECTED', message: expect.stringContaining('revoked') });
    });
  });

  describe('customer ↔ products', () => {
    let customerId: string;
    let lampId: string;
    let oldId: string;
    beforeAll(async () => {
      customerId = (await as(salesCookie).post('/customers', { name: 'Shah Lighting' }).expect(201)).body.data.id;
      lampId = (await create({ name: 'Desk Lamp', sku: 'DSK-1' })).id;
      oldId = (await create({ name: 'Old Tube', sku: 'TUBE-OLD', isActive: false })).id;
    });
    const timeline = async () =>
      (await as(salesCookie).get(`/customers/${customerId}/events`).expect(200)).body.data
        .filter((e: any) => e.meta?.product)
        .map((e: any) => e.meta.product);

    it('adds a product with a note, then changes the note', async () => {
      const link = (await as(salesCookie).put(`/customers/${customerId}/products/${lampId}`, { note: 'Monthly order' }).expect(200)).body.data;
      expect(link).toMatchObject({ note: 'Monthly order', product: { id: lampId, sku: 'DSK-1', imageUrl: null } });
      await as(salesCookie).put(`/customers/${customerId}/products/${lampId}`, { note: 'Quarterly' }).expect(200);
      await as(salesCookie).put(`/customers/${customerId}/products/${lampId}`, {}).expect(200); // nothing changed
      const list = (await as(viewerCookie).get(`/customers/${customerId}/products`).expect(404)).body; // OWN scope: not the viewer's
      expect(list.errorCode).toBe('CUSTOMER_NOT_FOUND');
      const mine = (await as(salesCookie).get(`/customers/${customerId}/products`).expect(200)).body.data;
      expect(mine).toHaveLength(1);
      expect(mine[0]).toMatchObject({ note: 'Quarterly', product: { name: 'Desk Lamp' } });
      expect(await timeline()).toEqual([
        { action: 'changed', name: 'Desk Lamp' },
        { action: 'added', name: 'Desk Lamp' },
      ]);
    });

    it('adds several products at once, skipping the ones already there; all or nothing', async () => {
      const a = (await create({ name: 'Spot A', sku: 'SPOT-A' })).id;
      const b = (await create({ name: 'Spot B', sku: 'SPOT-B' })).id;
      const url = `/customers/${customerId}/products`;
      expect(errorOf(await as(salesCookie).post(url, { productIds: [] }).expect(400))).toBe('VALIDATION_ERROR');
      expect(errorOf(await as(salesCookie).post(url, { productIds: [a, oldId] }).expect(400))).toBe('INVALID_REFERENCE');
      const unknown = '00000000-0000-4000-8000-000000000000';
      expect(errorOf(await as(salesCookie).post(url, { productIds: [a, unknown] }).expect(404))).toBe('PRODUCT_NOT_FOUND');
      expect(errorOf(await as(viewerCookie).post(url, { productIds: [a] }).expect(403))).toBe('FORBIDDEN');

      const res = await as(salesCookie).post(url, { productIds: [a, b, lampId, a], note: 'Showroom' }).expect(200);
      expect(res.body.data).toEqual({ added: 2, skipped: 1 });
      expect((await as(salesCookie).post(url, { productIds: [a, b] }).expect(200)).body.data).toEqual({ added: 0, skipped: 2 });
      const events = await timeline();
      expect(events.slice(0, 2).map((e: any) => e.name).sort()).toEqual(['Spot A', 'Spot B']);
    });

    it("pages a customer's products, oldest first", async () => {
      const seen: string[] = [];
      let cursor: string | null = null;
      do {
        const res: any = await as(salesCookie)
          .get(`/customers/${customerId}/products?limit=1${cursor ? `&cursor=${cursor}` : ''}`)
          .expect(200);
        seen.push(...res.body.data.map((l: any) => l.product.sku));
        cursor = res.body.meta.nextCursor;
      } while (cursor);
      expect(seen[0]).toBe('DSK-1');
      expect(seen.slice(1).sort()).toEqual(['SPOT-A', 'SPOT-B']);
      expect(errorOf(await as(salesCookie).get(`/customers/${customerId}/products?cursor=bad`).expect(400))).toBe('BAD_REQUEST');
    });

    it('lists the customers that have a product, within the data scope', async () => {
      const list = (await as(salesCookie).get(`/customers?productId=${lampId}`).expect(200)).body.data;
      expect(list.map((c: any) => c.id)).toEqual([customerId]);
      expect((await as(salesCookie).get(`/customers/count?productId=${lampId}`).expect(200)).body.data).toEqual({ count: 1 });
      expect((await as(otherCookie).get(`/customers?productId=${lampId}`).expect(200)).body.data).toEqual([]);
      expect((await as(salesCookie).get(`/customers?productId=${oldId}`).expect(200)).body.data).toEqual([]);
    });

    it('refuses inactive products, unknown products and other people\'s customers', async () => {
      const res = await as(salesCookie).put(`/customers/${customerId}/products/${oldId}`, {}).expect(400);
      expect(errorOf(res)).toBe('INVALID_REFERENCE');
      const unknown = '00000000-0000-4000-8000-000000000000';
      expect(errorOf(await as(salesCookie).put(`/customers/${customerId}/products/${unknown}`, {}).expect(404))).toBe('PRODUCT_NOT_FOUND');
      expect(errorOf(await as(otherCookie).put(`/customers/${customerId}/products/${lampId}`, {}).expect(404))).toBe('CUSTOMER_NOT_FOUND');
      expect(errorOf(await as(viewerCookie).put(`/customers/${customerId}/products/${lampId}`, {}).expect(403))).toBe('FORBIDDEN');
    });

    it('a product a customer has cannot be deleted', async () => {
      expect(errorOf(await as(adminCookie).delete(`/products/${lampId}`).expect(409))).toBe('PRODUCT_IN_USE');
    });

    it('removes the link, then the product can go', async () => {
      await as(salesCookie).delete(`/customers/${customerId}/products/${lampId}`).expect(200);
      expect(errorOf(await as(salesCookie).delete(`/customers/${customerId}/products/${lampId}`).expect(404))).toBe('PRODUCT_NOT_FOUND');
      expect((await timeline())[0]).toEqual({ action: 'removed', name: 'Desk Lamp' });
      await as(adminCookie).delete(`/products/${lampId}`).expect(200);
      expect(errorOf(await as(adminCookie).get(`/products/${lampId}`).expect(404))).toBe('PRODUCT_NOT_FOUND');
    });

    it('deleting the customer drops its links', async () => {
      await as(salesCookie).put(`/customers/${customerId}/products/${(await create({ name: 'Strip', sku: 'STRIP' })).id}`, {}).expect(200);
      await prisma.base.customer.delete({ where: { id: customerId } });
      expect(await prisma.base.customerProduct.count({ where: { customerId } })).toBe(0);
    });
  });

  it('disconnecting revokes the grant and keeps the files', async () => {
    drive.remove.mockClear();
    expect((await as(adminCookie).delete('/settings/drive').expect(200)).body.data).toEqual({ connected: false });
    expect(drive.revoke).toHaveBeenCalledWith('refresh-token-1');
    expect(drive.remove).not.toHaveBeenCalled();
    expect(await prisma.base.driveConnection.count()).toBe(0);
  });
});
