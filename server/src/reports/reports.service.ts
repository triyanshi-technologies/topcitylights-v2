import { Injectable } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { addDays, bucketsOf, periodOf, type ReportQuery } from './report-period.js';

/** Without a follow-up or change for this long, a customer needs attention. */
const QUIET_DAYS = 30;
const { sql } = Prisma;

/** GROUPING() of each grouping set below: the bit of a column is 0 when the row is grouped by it. */
const BOOK = { type: 31, source: 47, grade: 55, businessType: 59, country: 61, owner: 62, all: 63 };
const FOLLOW_UPS = { byUser: 0, byKind: 2, all: 3 };

interface BookRow {
  g: number;
  key: string | null;
  total: number;
  added: number;
  addedBefore: number;
  quiet: number;
}
interface FollowUpRow {
  g: number;
  actorId: string | null;
  kind: string | null;
  current: number;
  previous: number;
  customers: number;
  customersBefore: number;
}

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Every figure of the reports page and the dashboard, over the customers the user may see.
   * ponytail: customer_events has no index on `at`, so follow-ups scan the table; add one when it gets slow.
   */
  async summary(user: AuthUser, q: ReportQuery) {
    const db = this.prisma.base;
    const settings = await db.companySettings.findFirst({ select: { timezone: true } });
    const tz = settings?.timezone ?? 'Asia/Shanghai';
    const period = periodOf(q);

    // The same rule as scopeWhere(), for raw SQL.
    const owners = [...(user.role.dataScope === 'ALL' ? [] : [user.id]), ...(q.ownerId ? [q.ownerId] : [])];
    const visible = Prisma.join([sql`true`, ...owners.map((id) => sql`c.owner_id = ${id}::uuid`)], ' AND ');
    const midnight = (day: string) => sql`(${day}::timestamp AT TIME ZONE ${tz})`;
    const within = (column: Prisma.Sql, from: string, to: string) =>
      sql`(${column} >= ${midnight(from)} AND ${column} < ${midnight(addDays(to, 1))})`;
    const during = (column: Prisma.Sql) => within(column, period.from, period.to);
    // The period to compare with: usually earlier, but any dates will do, also ones that overlap.
    const earlier = (column: Prisma.Sql) => within(column, period.previousFrom, period.previousTo);
    const bucket = (column: Prisma.Sql) =>
      sql`to_char(date_trunc(${period.unit}, ${column} AT TIME ZONE ${tz}), 'YYYY-MM-DD')`;
    const isFollowUp = sql`e.kind IN ('NOTE', 'CALL', 'MEETING', 'VISIT')`;
    const quietBefore = new Date(Date.now() - QUIET_DAYS * 86_400_000);

    const trendOf = async (from: string, to: string) => {
      const rows = await db.$queryRaw<{ series: 'added' | 'followUps'; start: string; count: number }[]>(sql`
        SELECT 'added' AS series, ${bucket(sql`c.created_at`)} AS start, count(*)::int AS count
        FROM customers c WHERE ${visible} AND ${within(sql`c.created_at`, from, to)} GROUP BY 2
        UNION ALL
        SELECT 'followUps', ${bucket(sql`e.at`)}, count(*)::int
        FROM customer_events e JOIN customers c ON c.id = e.customer_id
        WHERE ${visible} AND ${isFollowUp} AND ${within(sql`e.at`, from, to)} GROUP BY 2`);
      const count = (series: string, start: string) => rows.find((r) => r.series === series && r.start === start)?.count ?? 0;
      return bucketsOf(from, to, period.unit).map((start) => ({ start, added: count('added', start), followUps: count('followUps', start) }));
    };

    const [book, followUps, trend, previousTrend, products, quiet, lookups, users] = await Promise.all([
      db.$queryRaw<BookRow[]>(sql`
        SELECT GROUPING(c.type_id, c.source_id, c.grade_id, c.business_type_id, c.country_code, c.owner_id)::int AS g,
          COALESCE(c.type_id::text, c.source_id::text, c.grade_id::text, c.business_type_id::text, c.country_code, c.owner_id::text) AS key,
          count(*)::int AS total,
          count(*) FILTER (WHERE ${during(sql`c.created_at`)})::int AS added,
          count(*) FILTER (WHERE ${earlier(sql`c.created_at`)})::int AS "addedBefore",
          count(*) FILTER (WHERE c.last_activity_at < ${quietBefore})::int AS quiet
        FROM customers c WHERE ${visible}
        GROUP BY GROUPING SETS ((c.type_id), (c.source_id), (c.grade_id), (c.business_type_id), (c.country_code), (c.owner_id), ())`),
      db.$queryRaw<FollowUpRow[]>(sql`
        SELECT GROUPING(e.actor_id, e.kind)::int AS g, e.actor_id::text AS "actorId", e.kind::text AS kind,
          count(*) FILTER (WHERE ${during(sql`e.at`)})::int AS current,
          count(*) FILTER (WHERE ${earlier(sql`e.at`)})::int AS previous,
          count(DISTINCT e.customer_id) FILTER (WHERE ${during(sql`e.at`)})::int AS customers,
          count(DISTINCT e.customer_id) FILTER (WHERE ${earlier(sql`e.at`)})::int AS "customersBefore"
        FROM customer_events e JOIN customers c ON c.id = e.customer_id
        WHERE ${visible} AND ${isFollowUp} AND (${during(sql`e.at`)} OR ${earlier(sql`e.at`)})
        GROUP BY GROUPING SETS ((e.actor_id, e.kind), (e.kind), ())`),
      trendOf(period.from, period.to),
      trendOf(period.previousFrom, period.previousTo),
      db.$queryRaw<{ id: string; name: string; sku: string; customers: number; added: number; addedBefore: number }[]>(sql`
        SELECT p.id::text, p.name, p.sku, count(*)::int AS customers,
          count(*) FILTER (WHERE ${during(sql`cp.created_at`)})::int AS added,
          count(*) FILTER (WHERE ${earlier(sql`cp.created_at`)})::int AS "addedBefore"
        FROM customer_products cp JOIN customers c ON c.id = cp.customer_id JOIN products p ON p.id = cp.product_id
        WHERE ${visible} GROUP BY p.id ORDER BY 4 DESC, p.name LIMIT 20`),
      db.customer.findMany({
        where: { AND: [...owners.map((ownerId) => ({ ownerId })), { lastActivityAt: { lt: quietBefore } }] },
        orderBy: [{ lastActivityAt: 'asc' }, { id: 'asc' }],
        take: 10,
        select: { id: true, code: true, name: true, lastActivityAt: true, owner: { select: { id: true, name: true } } },
      }),
      db.lookupValue.findMany({ where: { list: { not: 'COUNTRY' } }, select: { id: true, name: true } }),
      db.user.findMany({ select: { id: true, name: true, email: true } }),
    ]);

    const names = new Map(lookups.map((l) => [l.id, l.name]));
    const people = new Map(users.map((u) => [u.id, u.name || u.email]));
    const all = book.find((r) => r.g === BOOK.all);
    const allFollowUps = followUps.find((r) => r.g === FOLLOW_UPS.all);
    /** Largest first. `name` is null for countries (the client names them) and for customers without a value. */
    const breakdown = (g: number) =>
      book
        .filter((r) => r.g === g)
        .map((r) => ({ id: r.key, name: (r.key && names.get(r.key)) || null, total: r.total, added: r.added, addedBefore: r.addedBefore }))
        .sort((a, b) => b.total - a.total);

    const byOwner = new Map(book.filter((r) => r.g === BOOK.owner).map((r) => [r.key, r]));
    const byUser = followUps.filter((r) => r.g === FOLLOW_UPS.byUser);
    const team = [...new Set([...byOwner.keys(), ...byUser.map((r) => r.actorId)])].map((id) => {
      const own = byOwner.get(id);
      const done = byUser.filter((r) => r.actorId === id);
      return {
        id,
        name: (id && people.get(id)) || null,
        customers: own?.total ?? 0,
        added: own?.added ?? 0,
        addedBefore: own?.addedBefore ?? 0,
        quiet: own?.quiet ?? 0,
        kinds: Object.fromEntries(done.map((r) => [r.kind, r.current])),
        followUps: done.reduce((n, r) => n + r.current, 0),
        followUpsBefore: done.reduce((n, r) => n + r.previous, 0),
      };
    });

    return {
      period: { ...period, quietDays: QUIET_DAYS },
      totals: {
        customers: all?.total ?? 0,
        quiet: all?.quiet ?? 0,
        added: { current: all?.added ?? 0, previous: all?.addedBefore ?? 0 },
        followUps: { current: allFollowUps?.current ?? 0, previous: allFollowUps?.previous ?? 0 },
        contacted: { current: allFollowUps?.customers ?? 0, previous: allFollowUps?.customersBefore ?? 0 },
      },
      trend,
      previousTrend,
      kinds: ['NOTE', 'CALL', 'MEETING', 'VISIT'].map((kind) => {
        const r = followUps.find((x) => x.g === FOLLOW_UPS.byKind && x.kind === kind);
        return { kind, current: r?.current ?? 0, previous: r?.previous ?? 0 };
      }),
      breakdown: {
        type: breakdown(BOOK.type),
        source: breakdown(BOOK.source),
        grade: breakdown(BOOK.grade),
        businessType: breakdown(BOOK.businessType),
        country: breakdown(BOOK.country),
      },
      team: team.sort((a, b) => b.followUps - a.followUps || b.customers - a.customers),
      products,
      quiet,
    };
  }
}
