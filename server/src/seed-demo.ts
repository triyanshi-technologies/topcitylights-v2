/**
 * `npm run seed:demo`: fills an empty CRM with a sales team, the product catalog and customers with a
 * history (seed-demo-data.ts). For development and demos. Run `npm run seed` first.
 *
 * All or nothing, and only when there are no customers and no products: it never mixes with real data.
 * Runs without an actor, so the event log records it as SYSTEM. The log is append-only: its rows stay.
 *
 * The team has no password. Set SEED_DEMO_PASSWORD (8+ characters) to sign in as them.
 */
import 'dotenv/config';
import { PasswordHasher } from '@nestjs/authentication';
import { PrismaPg } from '@prisma/adapter-pg';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { newPassword } from './auth/schemas.js';
import { diff } from './customers/customer-diff.js';
import { PrismaClient, type Prisma } from './generated/prisma/client.js';
import {
  CUSTOMERS,
  PRODUCTS,
  TEAM,
  type DemoCustomer,
  type DemoFields,
  type Rep,
  type When,
} from './seed-demo-data.js';

export const toDate = (w: When) =>
  new Date(w.includes('T') ? w : `${w.replace(' ', 'T')}:00+08:00`);

export interface Ids {
  user: (name: Rep) => string;
  product: (sku: string) => { id: string; name: string };
  lookup: (list: 'TYPE' | 'SOURCE' | 'GRADE' | 'BUSINESS_TYPE', name: string) => string;
}

/** Replays a customer's steps into rows, with the same events the API writes. */
export function buildCustomer(c: DemoCustomer, ids: Ids) {
  const id = randomUUID();
  const created = toDate(c.created);
  const fields = (f: Partial<DemoFields>) => ({
    ...(f.type && { typeId: ids.lookup('TYPE', f.type) }),
    ...(f.source && { sourceId: ids.lookup('SOURCE', f.source) }),
    ...(f.grade && { gradeId: ids.lookup('GRADE', f.grade) }),
    ...(f.notes && { notes: f.notes }),
    ...(f.address && { address: f.address }),
    ...(f.postalCode && { postalCode: f.postalCode }),
  });
  const customer = {
    id,
    name: c.name,
    ...fields(c),
    businessTypeId: ids.lookup('BUSINESS_TYPE', c.business),
    countryCode: c.country,
    city: c.city,
    state: c.state ?? null,
    email: c.email,
    phone: c.phone ?? null,
    website: `https://${c.domain}`,
    ownerId: ids.user(c.rep),
    createdById: ids.user(c.rep),
    createdAt: created,
    lastActivityAt: created,
  } satisfies Prisma.CustomerCreateManyInput;
  const contacts: Prisma.CustomerContactCreateManyInput[] = [];
  const links: Prisma.CustomerProductCreateManyInput[] = [];
  const events: (Prisma.CustomerEventCreateManyInput & { at: Date })[] = [];
  const event = (at: Date, actorId: string, kind: Prisma.CustomerEventCreateManyInput['kind'], rest: { body?: string; meta?: object } = {}) =>
    events.push({ customerId: id, at, createdAt: at, updatedAt: at, actorId, kind, ...rest });

  event(created, customer.createdById, 'CREATED');
  for (const s of c.steps) {
    const at = toDate(s.at);
    const actor = s.by ? ids.user(s.by) : customer.ownerId;
    if ('kind' in s) {
      event(at, actor, s.kind, { body: s.body });
      customer.lastActivityAt = at;
    } else if ('set' in s) {
      const next = fields(s.set);
      event(at, actor, 'UPDATED', { meta: { changes: diff(customer, next) } });
      Object.assign(customer, next);
    } else if ('contact' in s) {
      contacts.push({ customerId: id, ...s.contact, isPrimary: !contacts.length, createdAt: at, updatedAt: at });
      event(at, actor, 'UPDATED', { meta: { contact: { action: 'added', name: s.contact.name } } });
    } else if ('products' in s) {
      for (const sku of s.products) {
        const p = ids.product(sku);
        links.push({ customerId: id, productId: p.id, note: s.note ?? null, createdById: actor, createdAt: at, updatedAt: at });
        event(at, actor, 'UPDATED', { meta: { product: { action: 'added', name: p.name } } });
      }
    } else {
      const toOwnerId = ids.user(s.owner);
      event(at, actor, 'OWNER_CHANGED', { meta: { fromOwnerId: customer.ownerId, toOwnerId } });
      customer.ownerId = toOwnerId;
      customer.lastActivityAt = at;
    }
  }
  return { customer, contacts, links, events };
}

/** Returns what was added, or null when the CRM already has customers or products. */
export async function seedDemo(prisma: PrismaClient, password?: string) {
  if ((await prisma.customer.count()) || (await prisma.product.count())) return null;
  const passwordHash = password ? await new PasswordHasher().hash(newPassword.parse(password)) : null;
  const roles = new Map((await prisma.role.findMany()).map((r) => [r.name, r.id]));
  const values = new Map(
    (await prisma.lookupValue.findMany({ where: { list: { not: 'COUNTRY' }, isActive: true } }))
      .map((v) => [`${v.list} ${v.name}`, v.id]),
  );
  const need = <T>(map: Map<string, T>, key: string, what: string): T => {
    const v = map.get(key);
    if (v === undefined) throw new Error(`Missing ${what} "${key}". Run \`npm run seed\` first; a renamed dropdown value has to be renamed back.`);
    return v;
  };

  return prisma.$transaction(
    async (tx) => {
      const users = new Map<string, string>();
      for (const { name, email, role, joined } of TEAM) {
        const at = toDate(joined);
        // An account that already has this email is used as it is.
        const u = await tx.user.upsert({
          where: { email },
          update: {},
          create: { email, name, roleId: need(roles, role, 'role'), status: 'ACTIVE', passwordHash, createdAt: at, updatedAt: at },
          select: { id: true },
        });
        users.set(name, u.id);
      }
      const manager = need(users, 'Zhang Min', 'user');
      const catalogAt = toDate('2026-03-02 10:30');
      const products = await tx.product.createManyAndReturn({
        data: PRODUCTS.map((p) => ({ ...p, createdById: manager, createdAt: catalogAt, updatedAt: catalogAt })),
        select: { id: true, sku: true, name: true },
      });
      const bySku = new Map(products.map((p) => [p.sku, p]));
      const ids: Ids = {
        user: (name) => need(users, name, 'user'),
        product: (sku) => need(bySku, sku, 'product'),
        lookup: (list, name) => need(values, `${list} ${name}`, 'dropdown value'),
      };

      // Customer codes and event ids are sequences: insert oldest first, so they follow the dates.
      const built = CUSTOMERS.map((c) => buildCustomer(c, ids)).sort((a, b) => +a.customer.createdAt - +b.customer.createdAt);
      await tx.customer.createMany({ data: built.map((b) => b.customer) });
      await tx.customerContact.createMany({ data: built.flatMap((b) => b.contacts) });
      await tx.customerProduct.createMany({ data: built.flatMap((b) => b.links) });
      const events = built.flatMap((b) => b.events).sort((a, b) => +a.at - +b.at);
      await tx.customerEvent.createMany({ data: events });
      return { users: TEAM.length, products: products.length, customers: built.length, events: events.length };
    },
    { maxWait: 10_000, timeout: 60_000 },
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.env.NODE_ENV === 'production') throw new Error('seed:demo is not for production.');
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });
  try {
    const added = await seedDemo(prisma, process.env.SEED_DEMO_PASSWORD);
    console.log(added ? `Demo data added: ${JSON.stringify(added)}` : 'There are customers or products already: nothing added.');
  } finally {
    await prisma.$disconnect();
  }
}
