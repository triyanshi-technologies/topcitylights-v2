import { CUSTOMERS, PRODUCTS, TEAM } from '../src/seed-demo-data.js';
import { seedDemo } from '../src/seed-demo.js';
import { as, login, startApp } from './harness.js';

let ctx: Awaited<ReturnType<typeof startApp>>;
beforeAll(async () => {
  ctx = await startApp();
});
afterAll(() => ctx?.app.close());

describe('seed:demo', () => {
  it('fills an empty CRM once', async () => {
    expect(await seedDemo(ctx.prisma.base, 'demo-password')).toMatchObject({
      users: TEAM.length,
      products: PRODUCTS.length,
      customers: CUSTOMERS.length,
    });
    expect(await seedDemo(ctx.prisma.base, 'demo-password')).toBeNull();
  });

  it('numbers customers and events in date order', async () => {
    const customers = await ctx.prisma.base.customer.findMany({ orderBy: { codeNumber: 'asc' }, select: { createdAt: true } });
    const events = await ctx.prisma.base.customerEvent.findMany({ orderBy: { id: 'asc' }, select: { at: true } });
    for (const dates of [customers.map((c: { createdAt: Date }) => +c.createdAt), events.map((e: { at: Date }) => +e.at)])
      expect(dates).toEqual(dates.toSorted((a: number, b: number) => a - b));
  });

  it('shows through the API as if entered there', async () => {
    const cookie = await login('li.wei@topcitylights.com', 'demo-password');
    const mine = (await as(cookie).get('/customers?limit=100').expect(200)).body.data;
    expect(mine.length).toBeGreaterThan(5);
    expect(new Set(mine.map((c: { owner: { name: string } }) => c.owner.name))).toEqual(new Set(['Li Wei']));

    const [found] = (await as(cookie).get('/customers?q=Travis').expect(200)).body.data;
    expect(found).toMatchObject({ name: 'Ridgeline Off-Road Supply LLC', type: { name: 'Customer' }, grade: { name: 'A' }, primaryContact: { name: 'Travis Boone' } });
    const events = (await as(cookie).get(`/customers/${found.id}/events?limit=100`).expect(200)).body.data;
    expect(events[0].at).toBe(found.lastActivityAt);
    expect(events.at(-1).kind).toBe('CREATED');
    const products = (await as(cookie).get(`/customers/${found.id}/products`).expect(200)).body.data;
    expect(products.map((p: { product: { sku: string } }) => p.product.sku).sort()).toEqual(['R812', 'R820', 'R821']);
  });
});
