import { contactSchema } from './customers/customer-contacts.service.js';
import { noteSchema } from './customers/customer-timeline.service.js';
import { customerCreateSchema } from './customers/customer.schemas.js';
import { productCreateSchema } from './products/product.schemas.js';
import { CUSTOMERS, PRODUCTS, TEAM, type DemoCustomer, type DemoFields } from './seed-demo-data.js';
import { buildCustomer, toDate, type Ids } from './seed-demo.js';

/** Fake ids are the names themselves, so the built rows read like the data. */
const ids: Ids = {
  user: (name) => name,
  product: (sku) => ({ id: sku, name: PRODUCTS.find((p) => p.sku === sku)!.name }),
  lookup: (_list, name) => name,
};
const FAIRS = { 'Canton Fair': ['2026-04-15/2026-04-19', '2026-10-15/2026-10-19'], Automechanika: ['2026-09-08/2026-09-12'], SEMA: ['2026-11-03/2026-11-06'] };
const HOLIDAYS = ['2026-04-06', '2026-05-01', '2026-05-04', '2026-05-05', '2026-06-19', '2026-09-25', ...[1, 2, 5, 6, 7].map((d) => `2026-10-0${d}`)];
const steps = (c: DemoCustomer) => c.steps;
const texts = (c: DemoCustomer) => [c.notes ?? '', ...c.steps.map((s) => ('body' in s ? s.body : 'set' in s ? (s.set.notes ?? '') : ''))];

describe('demo data', () => {
  it('passes the rules of the API', () => {
    for (const p of PRODUCTS) productCreateSchema.parse(p);
    expect(new Set(PRODUCTS.map((p) => p.sku.toLowerCase())).size).toBe(PRODUCTS.length);
    expect(new Set(CUSTOMERS.map((c) => c.name)).size).toBe(CUSTOMERS.length);
    for (const c of CUSTOMERS) {
      const { customer, contacts, events } = buildCustomer(c, ids);
      const { typeId, sourceId, businessTypeId, ownerId } = customer;
      // The fake ids are names, not uuids: check the other fields.
      customerCreateSchema.omit({ typeId: true, sourceId: true, gradeId: true, businessTypeId: true, ownerId: true }).parse(customer);
      expect([typeId, sourceId, businessTypeId, ownerId].every(Boolean), c.name).toBe(true);
      for (const x of contacts) contactSchema.parse(x);
      for (const e of events) if (e.body) noteSchema.parse({ kind: e.kind, body: e.body });
      for (const mail of [c.email, ...contacts.map((x) => x.email!)]) expect(mail.split('@')[1], c.name).toBe(c.domain);
      expect(contacts.filter((x) => x.isPrimary)).toHaveLength(1);
    }
  });

  it('happens in order, on working days, before the seed was written', () => {
    const joined = Math.max(...TEAM.map((t) => +toDate(t.joined)));
    for (const c of CUSTOMERS) {
      let last = joined;
      for (const w of [c.created, ...steps(c).map((s) => s.at)]) {
        const at = +toDate(w);
        expect(at, `${c.name} ${w}`).toBeGreaterThan(last);
        last = at;
        const day = w.slice(0, 10);
        const hour = Number(w.slice(11, 13));
        expect([1, 2, 3, 4, 5], `${c.name} ${w}`).toContain(new Date(`${day}T00:00Z`).getUTCDay());
        expect(HOLIDAYS, `${c.name} ${w}`).not.toContain(day);
        expect(hour >= 9 && hour < 18, `${c.name} ${w}`).toBe(true);
      }
      expect(last).toBeLessThan(+toDate('2026-12-23 09:00'));
    }
  });

  it('tells one story: products, stages, fairs and referrals agree', () => {
    for (const c of CUSTOMERS) {
      const { customer, links, events } = buildCustomer(c, ids);
      const skus = links.map((l) => l.productId);
      expect(new Set(skus).size, c.name).toBe(skus.length);
      for (const sku of skus) expect(PRODUCTS.find((p) => p.sku === sku)?.isActive, sku).not.toBe(false);
      // Every change on the timeline changes something.
      for (const e of events) {
        const changes = (e.meta as { changes?: unknown[] } | undefined)?.changes;
        if (changes) expect(changes.length, `${c.name} ${e.at.toISOString()}`).toBeGreaterThan(0);
      }
      const type = customer.typeId as DemoFields['type'];
      const ordered = texts(c).some((t) => /\border\b/i.test(t));
      if (type === 'Customer') expect(ordered && skus.length > 0, c.name).toBe(true);
      // SKUs written in the text are in the catalog; ones bought or offered are linked.
      const known = new Set(PRODUCTS.map((p) => p.sku));
      for (const t of texts(c)) for (const [sku] of t.matchAll(/\b(?:[XR]\d{3,4}|T127|LM-053|C62\d|A90\d-[\w-]+)\b/g)) expect(known, `${c.name}: ${t}`).toContain(sku);

      if (c.source === 'Exhibition') expect(texts(c).some((t) => /Canton Fair|Automechanika|SEMA/.test(t)), c.name).toBe(true);
      for (const s of steps(c))
        for (const [fair, dates] of Object.entries(FAIRS))
          if ('body' in s && s.kind === 'MEETING' && s.body.includes(fair)) {
            const day = s.at.slice(0, 10);
            expect(dates.some((d) => day >= d.split('/')[0]! && day <= d.split('/')[1]!), `${c.name} ${s.at}`).toBe(true);
          }
      if (c.source === 'Referral') {
        const by = CUSTOMERS.find((o) => o !== c && c.notes?.includes(o.name.replace(/ (LLC|Ltd\.?|Pty Ltd)$/, '').replace(/ Pty$/, '')));
        expect(by, c.name).toBeDefined();
        const became = steps(by!).find((s) => 'set' in s && s.set.type === 'Customer');
        expect(+toDate(became!.at), c.name).toBeLessThan(+toDate(c.created));
      }
    }
  });
});
