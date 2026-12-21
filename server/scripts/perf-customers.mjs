// Fills the TEST database with synthetic customers and prints the query plans the API relies on.
// By hand only, after an e2e run (it needs the schema and the test users):
//   node scripts/perf-customers.mjs [customers=200000]
// A Supabase free tier (500 MB) fits about 200k; use 1000000 where the database has room.
// The next e2e run resets the database.
import 'dotenv/config';
import pg from 'pg';

const url = process.env.TEST_DATABASE_URL;
const identity = (u) =>
  u ? `${new URL(u).hostname}${new URL(u).pathname}` : undefined;
if (!url) throw new Error('TEST_DATABASE_URL is not set');
if (
  [process.env.DATABASE_URL, process.env.DIRECT_URL]
    .map(identity)
    .includes(identity(url))
)
  throw new Error(
    'TEST_DATABASE_URL names the app database: refusing to fill it',
  );

const N = Number(process.argv[2] ?? 200_000);
const db = new pg.Client({ connectionString: url });
await db.connect();
const q = (sql, params) => db.query(sql, params);

const owner = (
  await q(`SELECT id FROM users WHERE email = 'sales@topcity.test'`)
).rows[0]?.id;
if (!owner)
  throw new Error(
    'Run the e2e suite first: it creates the schema and sales@topcity.test',
  );

try {
  // Synthetic rows don't belong in the event log.
  await q('ALTER TABLE customers DISABLE TRIGGER audit');
  await q('ALTER TABLE customer_contacts DISABLE TRIGGER audit');
  console.time(`seed ${N}`);
  for (let from = 1; from <= N; from += 50_000) {
    const to = Math.min(from + 49_999, N);
    await q(
      `INSERT INTO customers (id, name, email, phone, city, status, owner_id, last_activity_at)
       SELECT gen_random_uuid(), 'Perf Company ' || g, 'buyer' || g || '@perf' || (g % 997) || '.test',
              '+91 9' || lpad((g::bigint * 7919 % 1000000000)::text, 9, '0'),
              (ARRAY['Surat', 'Mumbai', 'Delhi', 'Pune'])[1 + g % 4],
              CASE WHEN g % 10 = 0 THEN 'POOL' ELSE 'ACTIVE' END::"CustomerStatus",
              CASE WHEN g % 10 = 0 THEN NULL ELSE $1::uuid END,
              now() - (g % 5000) * interval '1 minute'
         FROM generate_series($2::int, $3::int) g`,
      [owner, from, to],
    );
    // 1.5 contacts per customer: one primary each, a second for every other one.
    await q(
      `INSERT INTO customer_contacts (id, customer_id, name, email, phone, is_primary)
       SELECT gen_random_uuid(), c.id, 'Contact ' || c.code, 'contact.' || c.code_number || '@perf.test',
              '+91 8' || lpad(c.code_number::text, 9, '0'), k = 1
         FROM customers c CROSS JOIN generate_series(1, 2) k
        WHERE c.name LIKE 'Perf Company %' AND c.code_number > (SELECT max(code_number) - ($1::int) FROM customers)
          AND (k = 1 OR c.code_number % 2 = 0)`,
      [to - from + 1],
    );
    console.log(`  ${to} customers`);
  }
  console.timeEnd(`seed ${N}`);
  // VACUUM, not just ANALYZE: index-only scans need the visibility map, which autovacuum keeps in production.
  await q('VACUUM ANALYZE customers');
  await q('VACUUM ANALYZE customer_contacts');

  const plans = {
    'newest, scope ALL': `SELECT id FROM customers WHERE status = 'ACTIVE' ORDER BY code_number DESC LIMIT 26`,
    'newest, scope OWN': `SELECT id FROM customers WHERE status = 'ACTIVE' AND owner_id = '${owner}' ORDER BY code_number DESC LIMIT 26`,
    // Page 2+ in the shape SORTS sends: the inclusive bound first, so the index range-scans.
    'name, page 2': `SELECT id FROM customers WHERE status = 'ACTIVE' AND name_key >= 'perf company 5' AND (name_key > 'perf company 5' OR id > '00000000-0000-0000-0000-000000000000') ORDER BY name_key, id LIMIT 26`,
    lastActivity: `SELECT id FROM customers WHERE status = 'ACTIVE' ORDER BY last_activity_at DESC, id DESC LIMIT 26`,
    'lastActivity, deep page': `SELECT id FROM customers WHERE status = 'ACTIVE' AND last_activity_at <= now() - interval '3000 minutes' AND (last_activity_at < now() - interval '3000 minutes' OR id < 'ffffffff-ffff-ffff-ffff-ffffffffffff') ORDER BY last_activity_at DESC, id DESC LIMIT 26`,
    'search, rare': `SELECT id FROM customers WHERE status = 'ACTIVE' AND search_text LIKE '%buyer123457@%' ORDER BY code_number DESC LIMIT 26`,
    'search, common': `SELECT id FROM customers WHERE status = 'ACTIVE' AND search_text LIKE '%surat%' ORDER BY code_number DESC LIMIT 26`,
    'search, contact email': `SELECT id FROM customers WHERE status = 'ACTIVE' AND search_text LIKE '%contact.1234@%' ORDER BY code_number DESC LIMIT 26`,
    'count, all active': `SELECT count(*) FROM customers WHERE status = 'ACTIVE'`,
    'count, search': `SELECT count(*) FROM customers WHERE status = 'ACTIVE' AND search_text LIKE '%mumbai%'`,
  };
  for (const [label, sql] of Object.entries(plans)) {
    const plan = (await q(`EXPLAIN (ANALYZE, BUFFERS) ${sql}`)).rows.map(
      (r) => r['QUERY PLAN'],
    );
    console.log(
      `\n== ${label}: ${plan.at(-1)}\n${plan.slice(0, 6).join('\n')}`,
    );
  }
} finally {
  await q('ALTER TABLE customers ENABLE TRIGGER audit');
  await q('ALTER TABLE customer_contacts ENABLE TRIGGER audit');
  await db.end();
}
