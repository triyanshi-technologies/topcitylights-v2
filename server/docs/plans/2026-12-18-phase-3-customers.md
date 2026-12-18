# Phase 3: Customers: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the customer record with every field of the old CRM, configurable auto codes, contacts, the Active / Public Pool / Recycle Box statuses, a timeline, list and search sized for a million rows, and CSV import and export.

**Architecture:** One new Nest module, `CustomersModule` (`src/customers/`). Data lives in five new Postgres tables plus a column on `company_settings`, in one migration. The database does the work that must hold under concurrency or at scale:

- **Codes:** a sequence and a `BEFORE INSERT` trigger.
- **Search:** generated columns and a trigram index. Contact text reaches the customer row through statement-level triggers.
- **Status rules:** a `CHECK` constraint and guarded `UPDATE`s.
- **History:** row changes reach the Phase 1 event log through the existing `audit_row()` trigger. The customer timeline is a table the services write in the same transaction as each change.

Queries use the Prisma query API throughout, so `scopeWhere()` composes as it does everywhere else.

**Tech Stack:** NestJS 12 (ESM) · Prisma 7 (`@prisma/adapter-pg`) · PostgreSQL 17 + `pg_trgm` · Zod 4 · `@nestjs/authorization` · multer (bundled with `@nestjs/platform-express`) · `csv-parse` · Vitest + supertest.

**Spec:** [docs/specs/2026-12-18-phase-3-customers-design.md](../specs/2026-12-18-phase-3-customers-design.md). Its §12 lists what changed while planning.

## Global Constraints

- ESM: relative imports end in `.js`; tests use `vi.fn()`; no `__dirname`.
- Every JSON response goes through the Phase 1 envelope. Domain errors are `throw new AppError(status, ErrorCode.X, message, details?)` from `src/common/errors.ts`. The CSV export is the one `@RawResponse()` route.
- Writes that must reach the event log with an actor go through `prisma.db` or `prisma.tx()`. `prisma.base` is for reads and for tables without the audit trigger (`customer_stars`, `customer_events`).
- Every table has `created_at` + `updated_at` (`@default(now()) @updatedAt`) and a `touch_updated_at` trigger.
- Input is validated with Zod through `@Body({ schema })`, `@Query({ schema })` and `@Param(name, { schema })`; no DTO classes. Types used in decorated signatures are imported with `import type`.
- Signed-in routes carry `@ApiCookieAuth()`, and every route needs `@RequirePermission(…)`, because authorization denies by default. No new permissions: the Phase 1 `customer.*` set covers everything.
- A customer the user can't see answers **404 `CUSTOMER_NOT_FOUND`**, never 403.
- `code_number` is a BigInt and never leaves the API; timeline ids are BigInts and leave as strings.
- Lists never use OFFSET: keyset cursors only, and no totals (`/customers/count` is separate).
- One new npm dependency: `csv-parse`.
- Commits carry **no** AI or co-author attribution lines.
- Format with `npx prettier --write <files>`. Before every commit, `npx tsc --noEmit` and `npm run lint` must be clean.
- e2e: `PRISMA_USER_CONSENT_FOR_DANGEROUS_AI_ACTION="yes" npm run test:e2e`. The consent the user gave on 2026-12-18 covers resetting `topcity_test` only.
- e2e tests never assume an absolute code number: earlier tests move the sequence. They read `nextNumber` / `preview` from `GET /settings/customer-code` instead.

---

## File map

| File | Responsibility |
|---|---|
| `prisma/schema.prisma` | 2 enums, 5 models, back-relations, `CompanySettings.recycleRetentionDays` |
| `prisma/migrations/20261218180000_phase3_customers/migration.sql` (new) | tables, sequence, code trigger, generated columns, trigram index, contacts sync, `audit_row()` update, "Lead" |
| `src/common/errors.ts`, `src/openapi.ts` | 8 error codes, `ErrorDetail.row`, 413 |
| `src/prisma/prisma.service.ts` | `tx(fn, { timeout })` |
| `src/settings/lookup-lists.ts` | Type starter list starts with Lead |
| `src/settings/company-settings.service.ts` | `recycleRetentionDays` |
| `src/customers/customer-code.ts` (new) | `formatCode()`, `customerCodeSchema` |
| `src/customers/customer-code.service.ts` / `customer-code.controller.ts` (new) | `/settings/customer-code` |
| `src/customers/customer.schemas.ts` (new) | field rules, create/update/list schemas, `filterWhere()`, `escapeLike()`, cursors, `SORTS` |
| `src/customers/customer-access.ts` (new) | visibility, views, scope, 404/409 lookups, shared checks |
| `src/customers/customer-diff.ts` (new) | `diff()` and `maskAccount()` for `UPDATED` events |
| `src/customers/customers.service.ts` / `customers.controller.ts` (new) | list, count, detail, create, edit, star |
| `src/customers/customer-state.service.ts` / `customer-actions.controller.ts` (new) | transfer, release, claim, recycle, restore, delete forever, bulk |
| `src/customers/customer-purge.job.ts` (new) | 03:30 Recycle Box purge |
| `src/customers/customer-contacts.service.ts` / `customer-contacts.controller.ts` (new) | contacts and the primary rule |
| `src/customers/customer-timeline.service.ts` / `customer-timeline.controller.ts` (new) | events, notes |
| `src/customers/customer-csv.ts` (new) | `parseCsv()`, `buildImport()`, `csvCell()`, `EXPORT_HEADER` (pure) |
| `src/customers/customer-io.service.ts` / `customer-io.controller.ts` (new) | import and export |
| `src/customers/customers.module.ts` (new), `src/app.module.ts` | wiring |
| `test/harness.ts` | `put`, `upload()` |
| `test/phase3.e2e-spec.ts` (new) | Phase 3 e2e tests |
| `scripts/perf-customers.mjs` (new) | by-hand scale check on the test database |
| `docs/TASKS.md` | Phase 3 ticked; Phase 6 migration item dropped |

Route order matters: Express matches in registration order, so `GET /customers/export` and `GET /customers/count` must be registered before `GET /customers/:id`. `CustomersModule` lists `CustomerIoController` before `CustomersController`, and `count` is declared above `:id`.

---

### Task 1: Schema, migration, error codes

**Files:**
- Modify: `prisma/schema.prisma`, `src/common/errors.ts`, `src/openapi.ts`, `src/settings/lookup-lists.ts`
- Create: `prisma/migrations/20261218180000_phase3_customers/migration.sql`, `test/phase3.e2e-spec.ts`

**Interfaces:**
- Produces:
  - Prisma models `NumberSeries`, `Customer`, `CustomerContact`, `CustomerStar`, `CustomerEvent`; enums `CustomerStatus`, `CustomerEventKind`.
  - `ErrorCode.{CUSTOMER_NOT_FOUND, CONTACT_NOT_FOUND, NOTE_NOT_FOUND, ALREADY_CLAIMED, INVALID_STATUS, NEXT_NUMBER_TOO_LOW, IMPORT_INVALID, PAYLOAD_TOO_LARGE}`.
  - `ErrorDetail.row?: number`.
  - The e2e file's shared setup: `salesId/salesCookie`, `otherId/otherCookie` (Salespersons), `viewerCookie`, and the helpers `create()`, `typeId()`, `failure()`.

- [ ] **Step 1: Error codes.** In `src/common/errors.ts`, add before the closing `} as const;` of `ErrorCode`:

```ts
  // customers
  CUSTOMER_NOT_FOUND: 'CUSTOMER_NOT_FOUND',
  CONTACT_NOT_FOUND: 'CONTACT_NOT_FOUND',
  NOTE_NOT_FOUND: 'NOTE_NOT_FOUND',
  ALREADY_CLAIMED: 'ALREADY_CLAIMED',
  INVALID_STATUS: 'INVALID_STATUS',
  NEXT_NUMBER_TOO_LOW: 'NEXT_NUMBER_TOO_LOW',
  IMPORT_INVALID: 'IMPORT_INVALID',
  PAYLOAD_TOO_LARGE: 'PAYLOAD_TOO_LARGE',
```

Replace `ErrorDetail` with:

```ts
export interface ErrorDetail {
  field?: string;
  message: string;
  /** CSV imports: the spreadsheet row (the header is row 1). */
  row?: number;
}
```

Add `413: ErrorCode.PAYLOAD_TOO_LARGE,` to `DEFAULT_CODE` (multer's "File too large" arrives as a bare 413).

In `src/openapi.ts`, change the `details` item properties of `API_ERROR` to:

```ts
        properties: {
          field: { type: 'string' },
          message: { type: 'string' },
          row: { type: 'integer' },
        },
```

Run `npx vitest run src/openapi.spec.ts src/common`. Expected: PASS (the spec compares the enum with `Object.values(ErrorCode)`).

- [ ] **Step 2: Prisma schema.** In `prisma/schema.prisma`, add after `enum LocationStatus`:

```prisma
enum CustomerStatus {
  ACTIVE
  POOL
  RECYCLED
}

enum CustomerEventKind {
  CREATED
  UPDATED
  OWNER_CHANGED
  RELEASED
  CLAIMED
  RECYCLED
  RESTORED
  IMPORTED
  NOTE
  CALL
  MEETING
  VISIT
}
```

Add to `model User`, after `loginEvents LoginEvent[]`:

```prisma
  ownedCustomers   Customer[]      @relation("CustomerOwner")
  createdCustomers Customer[]      @relation("CustomerCreator")
  customerEvents   CustomerEvent[] @relation("CustomerEventActor")
  customerStars    CustomerStar[]
```

Add to `model LookupValue`, after `updatedAt`:

```prisma

  typeCustomers         Customer[] @relation("CustomerType")
  sourceCustomers       Customer[] @relation("CustomerSource")
  gradeCustomers        Customer[] @relation("CustomerGrade")
  businessTypeCustomers Customer[] @relation("CustomerBusinessType")
```

Add to `model CompanySettings`, after `timezone`:

```prisma
  /// Days a customer stays in the Recycle Box before the daily purge (1–365).
  recycleRetentionDays Int @default(30) @map("recycle_retention_days")
```

Append at the end of the file:

```prisma
/// Number formats for generated codes, one row per series (id = 'customer'). Audited.
/// The counter is the Postgres sequence customer_code_seq, not a column.
model NumberSeries {
  id        String   @id
  prefix    String   @default("CUST-")
  suffix    String   @default("")
  minDigits Int      @default(4) @map("min_digits")
  createdAt DateTime @default(now()) @map("created_at") @db.Timestamptz
  updatedAt DateTime @default(now()) @updatedAt @map("updated_at") @db.Timestamptz

  @@map("number_series")
}

/// Audited. Hand-written in the migration: the code trigger, the generated columns
/// (name_key, search_text), the status/owner CHECK, the name and trigram indexes.
model Customer {
  id              String         @id @default(uuid()) @db.Uuid
  /// From customer_code_seq. Sorts "newest". BigInt: never put it in a response.
  codeNumber      BigInt         @unique @default(dbgenerated("nextval('customer_code_seq'::regclass)")) @map("code_number")
  /// Set by the set_customer_code() trigger on insert; never changes.
  code            String         @unique @default(dbgenerated("''"))
  name            String
  typeId          String?        @map("type_id") @db.Uuid
  type            LookupValue?   @relation("CustomerType", fields: [typeId], references: [id], onDelete: Restrict)
  sourceId        String?        @map("source_id") @db.Uuid
  source          LookupValue?   @relation("CustomerSource", fields: [sourceId], references: [id], onDelete: Restrict)
  gradeId         String?        @map("grade_id") @db.Uuid
  grade           LookupValue?   @relation("CustomerGrade", fields: [gradeId], references: [id], onDelete: Restrict)
  businessTypeId  String?        @map("business_type_id") @db.Uuid
  businessType    LookupValue?   @relation("CustomerBusinessType", fields: [businessTypeId], references: [id], onDelete: Restrict)
  /// ISO alpha-2.
  countryCode     String?        @map("country_code")
  email           String?
  phone           String?
  fax             String?
  website         String?
  address         String?
  city            String?
  /// Province / state.
  state           String?
  postalCode      String?        @map("postal_code")
  bankName        String?        @map("bank_name")
  bankAccount     String?        @map("bank_account")
  notes           String?
  ownerId         String?        @map("owner_id") @db.Uuid
  owner           User?          @relation("CustomerOwner", fields: [ownerId], references: [id], onDelete: Restrict)
  status          CustomerStatus @default(ACTIVE)
  statusChangedAt DateTime?      @map("status_changed_at") @db.Timestamptz
  createdById     String?        @map("created_by") @db.Uuid
  createdBy       User?          @relation("CustomerCreator", fields: [createdById], references: [id], onDelete: SetNull)
  /// Milliseconds, like JS dates, so keyset cursors match exactly.
  lastActivityAt  DateTime       @default(dbgenerated("date_trunc('milliseconds', now())")) @map("last_activity_at") @db.Timestamptz
  /// Contact names, emails and phones, lower-cased. Kept by triggers on customer_contacts.
  contactsText    String?        @map("contacts_text")
  /// GENERATED ALWAYS (migration): lower(name). Read-only.
  nameKey         String?        @map("name_key")
  /// GENERATED ALWAYS (migration): what `q` searches. Read-only.
  searchText      String?        @map("search_text")
  createdAt       DateTime       @default(now()) @map("created_at") @db.Timestamptz
  updatedAt       DateTime       @default(now()) @updatedAt @map("updated_at") @db.Timestamptz

  contacts CustomerContact[]
  stars    CustomerStar[]
  events   CustomerEvent[]

  @@index([status, codeNumber])
  @@index([status, lastActivityAt(sort: Desc), id(sort: Desc)])
  @@index([ownerId])
  @@index([typeId])
  @@index([sourceId])
  @@index([gradeId])
  @@index([businessTypeId])
  @@index([countryCode])
  @@map("customers")
}

/// Audited. At most one primary per customer (partial unique index in the migration).
model CustomerContact {
  id         String   @id @default(uuid()) @db.Uuid
  customerId String   @map("customer_id") @db.Uuid
  customer   Customer @relation(fields: [customerId], references: [id], onDelete: Cascade)
  name       String
  title      String?
  email      String?
  phone      String?
  mobile     String?
  isPrimary  Boolean  @default(false) @map("is_primary")
  createdAt  DateTime @default(now()) @map("created_at") @db.Timestamptz
  updatedAt  DateTime @default(now()) @updatedAt @map("updated_at") @db.Timestamptz

  @@index([customerId])
  @@map("customer_contacts")
}

/// Personal favourites. Not audited.
model CustomerStar {
  userId     String   @map("user_id") @db.Uuid
  user       User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  customerId String   @map("customer_id") @db.Uuid
  customer   Customer @relation(fields: [customerId], references: [id], onDelete: Cascade)
  createdAt  DateTime @default(now()) @map("created_at") @db.Timestamptz
  updatedAt  DateTime @default(now()) @updatedAt @map("updated_at") @db.Timestamptz

  @@id([userId, customerId])
  @@index([customerId])
  @@map("customer_stars")
}

/// The customer timeline. Not audited, and kept apart from audit_log (12 months): it lives as long as the customer.
model CustomerEvent {
  id         BigInt            @id @default(autoincrement())
  customerId String            @map("customer_id") @db.Uuid
  customer   Customer          @relation(fields: [customerId], references: [id], onDelete: Cascade)
  at         DateTime          @default(now()) @db.Timestamptz
  /// null = the system (a job).
  actorId    String?           @map("actor_id") @db.Uuid
  actor      User?             @relation("CustomerEventActor", fields: [actorId], references: [id], onDelete: SetNull)
  kind       CustomerEventKind
  /// Manual notes only.
  body       String?
  meta       Json?
  createdAt  DateTime          @default(now()) @map("created_at") @db.Timestamptz
  updatedAt  DateTime          @default(now()) @updatedAt @map("updated_at") @db.Timestamptz

  @@index([customerId, id(sort: Desc)])
  @@map("customer_events")
}
```

Run `npx prisma format && npx prisma validate`. Expected: valid.

- [ ] **Step 3: Generate the migration.** No database is needed. Write the file without a BOM; the Bash heredoc is fine, PowerShell `Set-Content` is not.

```bash
M=prisma/migrations/20261218180000_phase3_customers
mkdir -p $M
git show HEAD:server/prisma/schema.prisma > "$TEMP/schema.prev.prisma"
{
cat <<'SQL'
-- Hand-written, ahead of the generated part: customers.code_number defaults to the sequence,
-- and pg_trgm backs the search index (Supabase keeps extensions in their own schema).
CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA extensions;
CREATE SEQUENCE customer_code_seq AS bigint;

SQL
npx prisma migrate diff --from-schema "$TEMP/schema.prev.prisma" --to-schema prisma/schema.prisma --script
cat <<'SQL'

-- ===========================================================================
-- Hand-written (Phase 3 spec §2)
-- ===========================================================================

ALTER SEQUENCE customer_code_seq OWNED BY customers.code_number;
INSERT INTO number_series (id) VALUES ('customer');

-- prefix + number + suffix. The number is padded to min_digits but never cut:
-- lpad('10000', 4, '0') would give '1000'.
CREATE FUNCTION set_customer_code() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  s number_series;
  n text := NEW.code_number::text;
BEGIN
  SELECT * INTO STRICT s FROM number_series WHERE id = 'customer';
  NEW.code := s.prefix
           || CASE WHEN length(n) >= s.min_digits THEN n ELSE lpad(n, s.min_digits, '0') END
           || s.suffix;
  RETURN NEW;
END $$;
CREATE TRIGGER set_code BEFORE INSERT ON customers FOR EACH ROW EXECUTE FUNCTION set_customer_code();

-- Generated columns. Prisma can't declare them, so its plain columns are swapped for them.
-- The API never writes them. They are computed after BEFORE triggers, so they see the code.
ALTER TABLE customers DROP COLUMN name_key, DROP COLUMN search_text;
ALTER TABLE customers
  ADD COLUMN name_key text GENERATED ALWAYS AS (lower(name)) STORED,
  ADD COLUMN search_text text GENERATED ALWAYS AS (lower(
    code || ' ' || name || ' ' || coalesce(email, '') || ' ' || coalesce(phone, '') || ' ' ||
    regexp_replace(coalesce(phone, ''), '\D', '', 'g') || ' ' || coalesce(website, '') || ' ' ||
    coalesce(city, '') || ' ' || coalesce(contacts_text, ''))) STORED;

-- A recycled customer keeps its owner, so restore can give it back.
ALTER TABLE customers ADD CONSTRAINT customers_status_owner CHECK (
  (status = 'ACTIVE' AND owner_id IS NOT NULL) OR (status = 'POOL' AND owner_id IS NULL) OR status = 'RECYCLED');

CREATE INDEX customers_status_name_key_id_idx ON customers (status, name_key, id);
CREATE INDEX customers_search_text_trgm_idx ON customers USING gin (search_text extensions.gin_trgm_ops);
CREATE INDEX customers_recycled_idx ON customers (status_changed_at) WHERE status = 'RECYCLED';
CREATE UNIQUE INDEX customer_contacts_one_primary ON customer_contacts (customer_id) WHERE is_primary;

-- customers.contacts_text, which search_text includes. Statement-level: an import batch of
-- 1,000 contacts updates its customers in one statement, not 1,000.
CREATE FUNCTION customer_contacts_sync() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE ids uuid[];
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT array_agg(DISTINCT customer_id) INTO ids FROM new_rows;
  ELSIF TG_OP = 'DELETE' THEN
    SELECT array_agg(DISTINCT customer_id) INTO ids FROM old_rows;
  ELSE
    SELECT array_agg(DISTINCT customer_id) INTO ids
      FROM (SELECT customer_id FROM new_rows UNION SELECT customer_id FROM old_rows) r;
  END IF;
  UPDATE customers c SET contacts_text = t.txt
    FROM (SELECT x.id,
                 (SELECT lower(string_agg(concat_ws(' ', cc.name, cc.email, cc.phone,
                                                    regexp_replace(cc.phone, '\D', '', 'g'), cc.mobile),
                                          ' ' ORDER BY cc.created_at))
                    FROM customer_contacts cc WHERE cc.customer_id = x.id) AS txt
            FROM unnest(ids) AS x(id)) t
   WHERE c.id = t.id AND c.contacts_text IS DISTINCT FROM t.txt;
  RETURN NULL;
END $$;
CREATE TRIGGER contacts_sync_insert AFTER INSERT ON customer_contacts
  REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION customer_contacts_sync();
CREATE TRIGGER contacts_sync_update AFTER UPDATE ON customer_contacts
  REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION customer_contacts_sync();
CREATE TRIGGER contacts_sync_delete AFTER DELETE ON customer_contacts
  REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION customer_contacts_sync();

-- audit_row(): derived columns stay out of the event log, and last_activity_at is noise like
-- updated_at, so a contacts sync or a note bumping the activity time logs nothing.
CREATE OR REPLACE FUNCTION audit_row() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  hidden  text[] := ARRAY['password_hash', 'secret', 'pending_secret'];
  noise   text[] := ARRAY['updated_at', 'last_login_at', 'last_activity_at'];
  derived text[] := ARRAY['search_text', 'name_key', 'contacts_text'];
  actor   text   := nullif(current_setting('app.actor_id', true), '');
  o       jsonb;
  n       jsonb;
  v_before jsonb;
  v_after  jsonb;
BEGIN
  IF TG_OP <> 'INSERT' THEN o := to_jsonb(OLD) - derived; END IF;
  IF TG_OP <> 'DELETE' THEN n := to_jsonb(NEW) - derived; END IF;

  IF TG_OP = 'UPDATE' THEN
    -- Changed columns only; secrets show as "[redacted]" so a change is still visible.
    SELECT jsonb_object_agg(k, CASE WHEN k = ANY(hidden) THEN '"[redacted]"'::jsonb ELSE o -> k END),
           jsonb_object_agg(k, CASE WHEN k = ANY(hidden) THEN '"[redacted]"'::jsonb ELSE n -> k END)
      INTO v_before, v_after
      FROM jsonb_object_keys(n) AS k
     WHERE (n -> k) IS DISTINCT FROM (o -> k)
       AND NOT k = ANY(noise);
    IF v_after IS NULL THEN RETURN NULL; END IF; -- nothing meaningful changed
  ELSE
    v_before := o - hidden;
    v_after  := n - hidden;
  END IF;

  INSERT INTO audit_log (actor_type, actor_id, action, entity, entity_id, before, after, ip, user_agent, request_id)
  VALUES (
    (CASE WHEN actor IS NULL THEN 'SYSTEM' ELSE 'USER' END)::"ActorType",
    actor::uuid,
    TG_OP,
    TG_TABLE_NAME,
    coalesce(n ->> 'id', o ->> 'id', n ->> 'user_id', o ->> 'user_id'),
    v_before,
    v_after,
    nullif(current_setting('app.ip', true), '')::inet,
    nullif(current_setting('app.user_agent', true), ''),
    nullif(current_setting('app.request_id', true), '')
  );
  RETURN NULL;
END $$;

CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON number_series     FOR EACH ROW EXECUTE FUNCTION audit_row();
CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON customers         FOR EACH ROW EXECUTE FUNCTION audit_row();
CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON customer_contacts FOR EACH ROW EXECUTE FUNCTION audit_row();

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['number_series','customers','customer_contacts','customer_stars','customer_events'] LOOP
    EXECUTE format('CREATE TRIGGER touch_updated_at BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION touch_updated_at()', t);
  END LOOP;
END $$;

-- The old CRM's "Lead" status becomes a Type value, listed first. Only on an already-seeded
-- database: on an empty one the seed adds it, and a row here would make the seed skip the list.
INSERT INTO lookup_values (id, list, name, sort_order)
SELECT gen_random_uuid(), 'TYPE', 'Lead', -1
 WHERE EXISTS (SELECT 1 FROM lookup_values WHERE list = 'TYPE')
ON CONFLICT DO NOTHING;
SQL
} > $M/migration.sql
head -c 3 $M/migration.sql | od -c | head -1   # must start with "-" "-", not a BOM
grep -c "CREATE TABLE" $M/migration.sql          # 5
npx prisma generate
```

Review the generated SQL. It must contain:

- five `CREATE TABLE` statements and the two enums;
- `"code_number" BIGINT NOT NULL DEFAULT nextval('customer_code_seq'::regclass)` and `"code" TEXT NOT NULL DEFAULT ''`;
- `ALTER TABLE "company_settings" ADD COLUMN "recycle_retention_days" INTEGER NOT NULL DEFAULT 30`;
- the foreign keys: customers → lookup_values ×4 and → users ×2 (`ON DELETE RESTRICT` / `SET NULL`); contacts, stars and events → customers `ON DELETE CASCADE`.

There must be **no** `DROP` statement except the two hand-written `DROP COLUMN`s.

- [ ] **Step 4: "Lead" in the seed.** In `src/settings/lookup-lists.ts`, change the `TYPE` starter list to:

```ts
  TYPE: ['Lead', 'Prospect', 'Customer', 'Supplier'],
```

- [ ] **Step 5: e2e scaffold and database tests.** Create `test/phase3.e2e-spec.ts`:

```ts
/** Phase 3 e2e: customers. TEST_DATABASE_URL is reset. Tests never assume an absolute code number. */
import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { pgCode } from '../src/common/http-error.filter.js';
import { as, createUser, errorOf, lastAudit, login, startApp, TEST_DB } from './harness.js';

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
  const create = async (cookie: string, body: object) => (await as(cookie).post('/customers', body).expect(201)).body.data;
  const typeId = async (name: string): Promise<string> =>
    (await prisma.base.lookupValue.findFirst({ where: { list: 'TYPE', name } })).id;
  const insert = async (name: string) =>
    (
      await prisma.base.$queryRaw`INSERT INTO customers (id, name, owner_id)
        VALUES (gen_random_uuid(), ${name}, ${adminId}::uuid) RETURNING id::text, code, code_number::text AS n`
    )[0];

  describe('database', () => {
    it('codes: the next sequence number in the number_series format, padded but never cut', async () => {
      const a = await insert('Db Seq A');
      expect(a.code).toBe(`CUST-${a.n.padStart(4, '0')}`);
      await prisma.base.$executeRaw`UPDATE number_series SET prefix = 'TY', suffix = '/X', min_digits = 1 WHERE id = 'customer'`;
      await prisma.base.$queryRaw`SELECT setval('customer_code_seq', 42, false)::text`;
      expect((await insert('Db Seq B')).code).toBe('TY42/X');
      await prisma.base.$executeRaw`UPDATE number_series SET prefix = 'CUST-', suffix = '', min_digits = 4 WHERE id = 'customer'`;
      await prisma.base.$executeRaw`DELETE FROM customers WHERE name LIKE 'Db Seq %'`;
    });

    it('search_text covers the customer and its contacts; derived columns never reach the event log', async () => {
      const { id } = (
        await prisma.base.$queryRaw`INSERT INTO customers (id, name, phone, owner_id)
          VALUES (gen_random_uuid(), 'Db MiXed Co', '+91 98765-43210', ${adminId}::uuid) RETURNING id::text`
      )[0];
      await prisma.base.$executeRaw`INSERT INTO customer_contacts (id, customer_id, name, email) VALUES
        (gen_random_uuid(), ${id}::uuid, 'Priya Shah', 'Priya@Example.com'), (gen_random_uuid(), ${id}::uuid, 'Ravi', NULL)`;
      const row = async () => (await prisma.base.$queryRaw`SELECT name_key, search_text FROM customers WHERE id = ${id}::uuid`)[0];
      const r = await row();
      expect(r.name_key).toBe('db mixed co');
      expect(r.search_text).toContain('9876543210');
      expect(r.search_text).toContain('priya@example.com');
      expect(r.search_text).toContain('ravi');
      await prisma.base.$executeRaw`DELETE FROM customer_contacts WHERE customer_id = ${id}::uuid AND name = 'Priya Shah'`;
      expect((await row()).search_text).not.toContain('priya');
      expect(await lastAudit({ entity: 'customers', entityId: id, action: 'UPDATE' })).toBeNull();
      const inserted = await lastAudit({ entity: 'customers', entityId: id, action: 'INSERT' });
      expect(inserted.after).toHaveProperty('code');
      expect(inserted.after).not.toHaveProperty('search_text');
      await prisma.base.$executeRaw`DELETE FROM customers WHERE id = ${id}::uuid`;
    });

    it('ACTIVE needs an owner, POOL has none; one primary contact per customer', async () => {
      expect(await failure(prisma.base.$executeRaw`INSERT INTO customers (id, name) VALUES (gen_random_uuid(), 'Db No Owner')`)).toBe('23514');
      expect(
        await failure(
          prisma.base.$executeRaw`INSERT INTO customers (id, name, status, owner_id)
            VALUES (gen_random_uuid(), 'Db Owned Pool', 'POOL', ${adminId}::uuid)`,
        ),
      ).toBe('23514');
      const { id } = await insert('Db Primary');
      expect(
        await failure(
          prisma.base.$executeRaw`INSERT INTO customer_contacts (id, customer_id, name, is_primary) VALUES
            (gen_random_uuid(), ${id}::uuid, 'A', true), (gen_random_uuid(), ${id}::uuid, 'B', true)`,
        ),
      ).toBe('23505');
      await prisma.base.$executeRaw`DELETE FROM customers WHERE id = ${id}::uuid`;
    });

    it('"Lead" is the first Type', async () => {
      expect((await as(salesCookie).get('/lookups/type').expect(200)).body.data[0].name).toBe('Lead');
    });
  });
});
```

Later tasks add their `describe` blocks inside the top-level `describe`, after the previous one, in task order.

- [ ] **Step 6: Verify.** Run `npx tsc --noEmit && npm run lint && npx vitest run && PRISMA_USER_CONSENT_FOR_DANGEROUS_AI_ACTION="yes" npm run test:e2e`. Expected:

- all pass;
- the foundation test "every table has created_at and updated_at" covers the five new tables;
- lint may warn that `errorOf`, `create`, `typeId`, `otherId`, `otherCookie` and `viewerCookie` are unused, until Tasks 2 to 4 use them.

- [ ] **Step 7: Commit.**

```bash
git add prisma src/common/errors.ts src/openapi.ts src/settings/lookup-lists.ts test/phase3.e2e-spec.ts
git commit -m "feat(server): Phase 3 schema - customers, contacts, stars, timeline, code sequence, trigram search"
```

---

### Task 2: Customer code settings

**Files:**
- Create: `src/customers/customer-code.ts`, `src/customers/customer-code.spec.ts`, `src/customers/customer-code.service.ts`, `src/customers/customer-code.controller.ts`, `src/customers/customers.module.ts`
- Modify: `src/app.module.ts`, `test/phase3.e2e-spec.ts`

**Interfaces:**
- Consumes: `NumberSeries`, `customer_code_seq` (Task 1); `AuditService.log()`.
- Produces:
  - `formatCode(format: { prefix: string; suffix: string; minDigits: number }, n: number | bigint): string`
  - `customerCodeSchema`
  - `GET|PATCH /settings/customer-code` → `{ prefix, suffix, minDigits, nextNumber, preview }`
  - `CustomersModule` (later tasks add to it).

- [ ] **Step 1: Failing unit test.** Create `src/customers/customer-code.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { customerCodeSchema, formatCode } from './customer-code.js';

describe('formatCode', () => {
  it('pads to minDigits and grows past it, like the database trigger', () => {
    expect(formatCode({ prefix: 'CUST-', suffix: '', minDigits: 4 }, 1)).toBe('CUST-0001');
    expect(formatCode({ prefix: 'TY', suffix: '', minDigits: 4 }, 10000n)).toBe('TY10000');
    expect(formatCode({ prefix: '', suffix: '/IN', minDigits: 1 }, 7)).toBe('7/IN');
  });
});

describe('customerCodeSchema', () => {
  it('prefix and suffix: up to 10 letters, digits, - _ / .', () => {
    for (const ok of ['', 'CUST-', 'A/B.C_D'])
      expect(customerCodeSchema.safeParse({ prefix: ok }).success).toBe(true);
    for (const bad of ['TOO-LONG-PREFIX', 'a b', '<x>'])
      expect(customerCodeSchema.safeParse({ prefix: bad }).success).toBe(false);
  });

  it('minDigits 1–10, nextNumber from 1', () => {
    expect(customerCodeSchema.safeParse({ minDigits: 0 }).success).toBe(false);
    expect(customerCodeSchema.safeParse({ minDigits: 11 }).success).toBe(false);
    expect(customerCodeSchema.safeParse({ nextNumber: 0 }).success).toBe(false);
    expect(customerCodeSchema.safeParse({ minDigits: 6, nextNumber: 1335 }).success).toBe(true);
  });
});
```

Run `npx vitest run src/customers`. Expected: FAIL (module not found).

- [ ] **Step 2: `src/customers/customer-code.ts`.**

```ts
import { z } from 'zod';

const affix = z
  .string()
  .regex(/^[A-Za-z0-9\-_/.]{0,10}$/, 'Up to 10 letters, digits, - _ / or .');

export const customerCodeSchema = z.object({
  prefix: affix.optional(),
  suffix: affix.optional(),
  minDigits: z.number().int().min(1).max(10).optional(),
  nextNumber: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER).optional(),
});

export interface CodeFormat {
  prefix: string;
  suffix: string;
  minDigits: number;
}

/** The set_customer_code() trigger's rule: pad to minDigits, never cut. */
export const formatCode = (f: CodeFormat, n: number | bigint) =>
  f.prefix + String(n).padStart(f.minDigits, '0') + f.suffix;
```

Run `npx vitest run src/customers`. Expected: PASS.

- [ ] **Step 3: Service.** Create `src/customers/customer-code.service.ts`:

```ts
import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { AuditService } from '../audit/audit.service.js';
import { AppError, ErrorCode } from '../common/errors.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { customerCodeSchema, formatCode } from './customer-code.js';

const SERIES = 'customer';

@Injectable()
export class CustomerCodeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async get() {
    const format = await this.prisma.base.numberSeries.findUniqueOrThrow({
      where: { id: SERIES },
      select: { prefix: true, suffix: true, minDigits: true },
    });
    const nextNumber = await this.nextNumber();
    return { ...format, nextNumber, preview: formatCode(format, nextNumber) };
  }

  /** Format changes apply to customers created afterwards. The number only moves up, so codes stay unique. */
  async update(input: z.infer<typeof customerCodeSchema>) {
    const { nextNumber, ...format } = input;
    if (nextNumber !== undefined) {
      const current = await this.nextNumber();
      if (nextNumber < current)
        throw new AppError(
          400,
          ErrorCode.NEXT_NUMBER_TOO_LOW,
          `The next number must be at least ${current}`,
        );
      if (nextNumber > current) {
        // greatest(): inserts since the check above can't be pushed back into reuse.
        // ponytail: not atomic with a concurrent nextval(); the window is one round trip on an admin action.
        await this.prisma.base.$queryRaw`
          SELECT setval('customer_code_seq',
            greatest(${nextNumber}::bigint,
                     (SELECT CASE WHEN is_called THEN last_value + 1 ELSE last_value END FROM customer_code_seq)),
            false)::text`;
        // A sequence has no trigger: log the change ourselves.
        await this.audit.log({
          action: 'settings.customer_code.next_number_changed',
          entity: 'number_series',
          entityId: SERIES,
          meta: { from: current, to: nextNumber },
        });
      }
    }
    if (Object.keys(format).length)
      await this.prisma.db.numberSeries.update({ where: { id: SERIES }, data: format });
    return this.get();
  }

  /** What the next insert gets: last_value + 1, or last_value before the first nextval(). */
  private async nextNumber(): Promise<number> {
    const [seq] = await this.prisma.base.$queryRaw<{ last_value: bigint; is_called: boolean }[]>`
      SELECT last_value, is_called FROM customer_code_seq`;
    return Number(seq!.is_called ? seq!.last_value + 1n : seq!.last_value);
  }
}
```

- [ ] **Step 4: Controller and module.** Create `src/customers/customer-code.controller.ts`:

```ts
import { Body, Controller, Get, Patch } from '@nestjs/common';
import { ApiCookieAuth } from '@nestjs/swagger';
import { z } from 'zod';
import { RequirePermission } from '../rbac/permission.policy.js';
import { customerCodeSchema } from './customer-code.js';
import { CustomerCodeService } from './customer-code.service.js';

@ApiCookieAuth()
@Controller('settings/customer-code')
@RequirePermission('settings.manage')
export class CustomerCodeController {
  constructor(private readonly codes: CustomerCodeService) {}

  @Get()
  get() {
    return this.codes.get();
  }

  @Patch()
  update(@Body({ schema: customerCodeSchema }) body: z.infer<typeof customerCodeSchema>) {
    return this.codes.update(body);
  }
}
```

Create `src/customers/customers.module.ts`:

```ts
import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { CustomerCodeController } from './customer-code.controller.js';
import { CustomerCodeService } from './customer-code.service.js';

@Module({
  imports: [AuditModule],
  controllers: [CustomerCodeController],
  providers: [CustomerCodeService],
})
export class CustomersModule {}
```

In `src/app.module.ts`, import `CustomersModule` from `./customers/customers.module.js` and add it after `AccountModule` in `imports`.

- [ ] **Step 5: e2e.** Add to `test/phase3.e2e-spec.ts`, after the `database` block:

```ts
  describe('customer code settings', () => {
    it('GET shows the format, the next number and a preview; settings.manage only', async () => {
      const s = (await as(adminCookie).get('/settings/customer-code').expect(200)).body.data;
      expect(s).toMatchObject({ prefix: 'CUST-', suffix: '', minDigits: 4 });
      expect(s.preview).toBe(`CUST-${String(s.nextNumber).padStart(4, '0')}`);
      expect(errorOf(await as(salesCookie).get('/settings/customer-code').expect(403))).toBe('FORBIDDEN');
    });

    it('PATCH changes the format and raises the next number, never lowers it; both are logged', async () => {
      const before = (await as(adminCookie).get('/settings/customer-code')).body.data;
      const to = before.nextNumber + 1000;
      const s = (
        await as(adminCookie)
          .patch('/settings/customer-code', { prefix: 'TC/', suffix: '-IN', minDigits: 6, nextNumber: to })
          .expect(200)
      ).body.data;
      expect(s).toEqual({ prefix: 'TC/', suffix: '-IN', minDigits: 6, nextNumber: to, preview: `TC/${String(to).padStart(6, '0')}-IN` });
      expect(await lastAudit({ action: 'settings.customer_code.next_number_changed' })).toMatchObject({
        actorId: adminId,
        meta: { from: before.nextNumber, to },
      });
      expect(await lastAudit({ entity: 'number_series', entityId: 'customer', action: 'UPDATE' })).toMatchObject({ actorId: adminId });
      expect(errorOf(await as(adminCookie).patch('/settings/customer-code', { nextNumber: to - 1 }).expect(400))).toBe('NEXT_NUMBER_TOO_LOW');
      expect(errorOf(await as(adminCookie).patch('/settings/customer-code', { prefix: 'BAD PREFIX' }).expect(400))).toBe('VALIDATION_ERROR');
      await as(adminCookie).patch('/settings/customer-code', { prefix: 'CUST-', suffix: '', minDigits: 4 }).expect(200);
    });
  });
```

- [ ] **Step 6: Verify and commit.** Run `npx tsc --noEmit && npm run lint && npx vitest run` and the e2e suite. Expected: all pass.

```bash
git add src/customers src/app.module.ts test/phase3.e2e-spec.ts
git commit -m "feat(server): customer code settings - prefix, suffix, min digits, next number with preview"
```

---

### Task 3: Customer record: create, read, edit

**Files:**
- Create: `src/customers/customer.schemas.ts`, `src/customers/customer.schemas.spec.ts`, `src/customers/customer-diff.ts`, `src/customers/customer-diff.spec.ts`, `src/customers/customer-access.ts`, `src/customers/customers.service.ts`, `src/customers/customers.controller.ts`
- Modify: `src/customers/customers.module.ts`, `test/phase3.e2e-spec.ts`

**Interfaces:**
- Consumes: `scopeWhere()`, `hasPermission()`, `ISO_COUNTRY_CODES`, `Page`.
- Produces:
  - from `customer.schemas.ts`:
    - `text(max)`, `email`, `phone`, `idParam`;
    - `customerFields`, `customerCreateSchema`, `customerUpdateSchema`;
    - `customerFilterSchema`, `customerListSchema`;
    - types `CustomerCreate`, `CustomerUpdate`, `CustomerFilter`, `CustomerListQuery`, `CustomerView`, `CustomerField`;
    - `escapeLike()`, `filterWhere(f)`, `SORTS`, `encodeCursor()`, `decodeCursor()`.
  - from `customer-access.ts`:
    - `inScope(user)`, `visibleWhere(user)`, `viewWhere(user, view)`, `customerWhere(user, filter)`;
    - `findVisible(prisma, user, id)`, `findEditable(prisma, user, id)` → `{ id, status, ownerId }`;
    - `requireActiveUser(prisma, id)`, `defaultTypeId(prisma)`, `requirePermission(user, permission)`;
    - `customerNotFound()`, `invalidStatus(message?)`.
  - from `customer-diff.ts`: `diff(prev, next): Change[]`, `maskAccount(v)`.
  - `CustomersService.{list, count, get, create, update, star}`. Task 4 tests the list, count and star routes; their code is written here so the service and the route order live in one place.
  - Routes: `POST /customers`, `GET /customers/:id`, `PATCH /customers/:id` (plus Task 4's `GET /customers`, `GET /customers/count`, `PUT|DELETE /customers/:id/star`).

- [ ] **Step 1: Failing unit tests.** Create `src/customers/customer.schemas.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { customerCreateSchema, decodeCursor, encodeCursor, escapeLike, filterWhere, SORTS } from './customer.schemas.js';

const ID = '0b6f1c2e-8a7d-4c3b-9e1f-2a3b4c5d6e7f';

describe('customerCreateSchema', () => {
  it('needs only a name; blanks become null; emails are lower-cased', () => {
    expect(customerCreateSchema.parse({ name: ' Acme ', email: ' A@B.COM ', city: '' })).toEqual({
      name: 'Acme',
      email: 'a@b.com',
      city: null,
    });
    expect(customerCreateSchema.safeParse({ name: ' ' }).success).toBe(false);
    expect(customerCreateSchema.safeParse({ name: 'x', email: 'nope' }).success).toBe(false);
    expect(customerCreateSchema.safeParse({ name: 'x', phone: 'call me' }).success).toBe(false);
  });

  it('country codes are ISO alpha-2, any case', () => {
    expect(customerCreateSchema.parse({ name: 'x', countryCode: 'in' }).countryCode).toBe('IN');
    expect(customerCreateSchema.safeParse({ name: 'x', countryCode: 'XX' }).success).toBe(false);
  });
});

describe('escapeLike', () => {
  it('escapes the LIKE wildcards and the escape character', () => {
    expect(escapeLike('50%_off\\')).toBe('50\\%\\_off\\\\');
  });
});

describe('filterWhere', () => {
  it('searches the lower-cased text, plus the digits of a phone-like query', () => {
    expect(filterWhere({ view: 'active', q: 'Acme' }).OR).toEqual([{ searchText: { contains: 'acme' } }]);
    expect(filterWhere({ view: 'active', q: '+91 98765' }).OR).toEqual([
      { searchText: { contains: '+91 98765' } },
      { searchText: { contains: '9198765' } },
    ]);
    expect(filterWhere({ view: 'active' }).OR).toBeUndefined();
  });
});

describe('cursors', () => {
  it('round-trip, and tampered ones are refused', () => {
    expect(decodeCursor(encodeCursor('acme', ID))).toEqual(['acme', ID]);
    expect(decodeCursor('not-a-cursor')).toBeNull();
    expect(decodeCursor(encodeCursor('acme', 'not-a-uuid'))).toBeNull();
  });

  it('each sort validates its own value', () => {
    expect(SORTS.newest.after('42', ID)).toEqual({ codeNumber: { lt: 42n } });
    expect(SORTS.newest.after('12; DROP', ID)).toBeNull();
    expect(SORTS.lastActivity.after('yesterday', ID)).toBeNull();
    expect(SORTS.name.after('acme', ID)).toEqual({ OR: [{ nameKey: { gt: 'acme' } }, { nameKey: 'acme', id: { gt: ID } }] });
  });
});
```

Create `src/customers/customer-diff.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { diff, maskAccount } from './customer-diff.js';

describe('diff', () => {
  it('lists changed fields only, in field order, with bank accounts masked', () => {
    const prev = { name: 'Acme', city: 'Surat', bankAccount: '001122334455', email: null };
    expect(diff(prev, { name: 'Acme', city: 'Pune', bankAccount: '998877665544', email: undefined })).toEqual([
      { field: 'city', from: 'Surat', to: 'Pune' },
      { field: 'bankAccount', from: '••••4455', to: '••••5544' },
    ]);
  });

  it('clearing a field is a change to null', () => {
    expect(diff({ city: 'Surat' }, { city: null })).toEqual([{ field: 'city', from: 'Surat', to: null }]);
  });
});

describe('maskAccount', () => {
  it('shows the last 4 characters of longer values only', () => {
    expect(maskAccount('123')).toBe('••••');
    expect(maskAccount(null)).toBeNull();
  });
});
```

Run `npx vitest run src/customers`. Expected: FAIL (modules not found).

- [ ] **Step 2: `src/customers/customer.schemas.ts`.**

```ts
import { z } from 'zod';
import type { Prisma } from '../generated/prisma/client.js';
import { ISO_COUNTRY_CODES } from '../settings/lookup-lists.js';

export const idParam = z.uuid();

/** Optional free text: trimmed; '' clears it (null). */
export const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((s) => s || null)
    .nullable()
    .optional();

/** The profile's phone rule. */
export const phone = z
  .string()
  .trim()
  .regex(/^(\+?[\d\s()-]{3,30})?$/, 'Use digits, spaces, +, - and ()')
  .transform((s) => s || null)
  .nullable()
  .optional();

/** Lower-cased; '' clears it. */
export const email = z
  .string()
  .trim()
  .max(254)
  .transform((s) => s.toLowerCase() || null)
  .pipe(z.email().nullable())
  .nullable()
  .optional();

const lookupId = z.uuid().nullable().optional();
const country = z
  .string()
  .trim()
  .transform((s) => s.toUpperCase() || null)
  .refine((c) => c === null || ISO_COUNTRY_CODES.includes(c), 'Unknown country code')
  .nullable()
  .optional();

/** Every editable field of a customer, in timeline order. Only the name is required. */
export const customerFields = {
  name: z.string().trim().min(1, 'Required').max(200),
  typeId: lookupId,
  sourceId: lookupId,
  gradeId: lookupId,
  businessTypeId: lookupId,
  countryCode: country,
  email,
  phone,
  fax: phone,
  website: text(255),
  address: text(500),
  city: text(100),
  state: text(100),
  postalCode: text(20),
  bankName: text(100),
  bankAccount: text(50),
  notes: text(5000),
};
export type CustomerField = keyof typeof customerFields;

export const customerCreateSchema = z.object({ ...customerFields, ownerId: z.uuid().optional() });
export const customerUpdateSchema = z.object(customerFields).partial();
export type CustomerCreate = z.infer<typeof customerCreateSchema>;
export type CustomerUpdate = z.infer<typeof customerUpdateSchema>;

const optionalId = z.uuid().optional();
export const customerFilterSchema = z.object({
  view: z.enum(['active', 'pool', 'recycled', 'starred']).default('active'),
  /** 3+ characters: the shortest string a trigram index can use. */
  q: z.string().trim().min(3).max(100).optional(),
  typeId: optionalId,
  sourceId: optionalId,
  gradeId: optionalId,
  businessTypeId: optionalId,
  countryCode: z.string().trim().toUpperCase().length(2).optional(),
  ownerId: optionalId,
  createdFrom: z.coerce.date().optional(),
  createdTo: z.coerce.date().optional(),
});
export const customerListSchema = customerFilterSchema.extend({
  sort: z.enum(['newest', 'name', 'lastActivity']).default('newest'),
  cursor: z.string().max(500).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});
export type CustomerFilter = z.infer<typeof customerFilterSchema>;
export type CustomerListQuery = z.infer<typeof customerListSchema>;
export type CustomerView = CustomerFilter['view'];

/** Prisma's `contains` hands % and _ to LIKE as wildcards: escape them, and the escape character. */
export const escapeLike = (s: string) => s.replace(/[\\%_]/g, '\\$&');

/** Filters and search. The view and the data scope come from customer-access.ts. */
export function filterWhere(f: CustomerFilter): Prisma.CustomerWhereInput {
  const where: Prisma.CustomerWhereInput = {
    typeId: f.typeId,
    sourceId: f.sourceId,
    gradeId: f.gradeId,
    businessTypeId: f.businessTypeId,
    countryCode: f.countryCode,
    ownerId: f.ownerId,
    createdAt: { gte: f.createdFrom, lte: f.createdTo },
  };
  if (f.q) {
    const q = f.q.toLowerCase();
    const digits = q.replace(/\D/g, '');
    // "98765 43210" also finds "+91-98765-43210" through the digits-only copy in search_text.
    const phoneLike = /^[\d\s()+.-]+$/.test(q) && digits.length >= 3 && digits !== q;
    where.OR = [
      { searchText: { contains: escapeLike(q) } },
      ...(phoneLike ? [{ searchText: { contains: digits } }] : []),
    ];
  }
  return where;
}

interface CursorRow {
  id: string;
  codeNumber: bigint;
  nameKey: string | null;
  lastActivityAt: Date;
}
interface Sort {
  orderBy: Prisma.CustomerOrderByWithRelationInput[];
  value(row: CursorRow): string;
  /** The rows after the cursor; null when the value is not one this sort produces. */
  after(value: string, id: string): Prisma.CustomerWhereInput | null;
}

/** Each sort has its own index (migration), so every page is an index range scan. */
export const SORTS: Record<CustomerListQuery['sort'], Sort> = {
  newest: {
    orderBy: [{ codeNumber: 'desc' }],
    value: (r) => r.codeNumber.toString(),
    after: (v) => (/^\d{1,19}$/.test(v) ? { codeNumber: { lt: BigInt(v) } } : null),
  },
  name: {
    orderBy: [{ nameKey: 'asc' }, { id: 'asc' }],
    value: (r) => r.nameKey ?? '',
    after: (v, id) => ({ OR: [{ nameKey: { gt: v } }, { nameKey: v, id: { gt: id } }] }),
  },
  lastActivity: {
    orderBy: [{ lastActivityAt: 'desc' }, { id: 'desc' }],
    value: (r) => r.lastActivityAt.toISOString(),
    after: (v, id) => {
      const at = new Date(v);
      return Number.isNaN(at.getTime())
        ? null
        : { OR: [{ lastActivityAt: { lt: at } }, { lastActivityAt: at, id: { lt: id } }] };
    },
  },
};

/** Opaque to clients: base64url of [sort value, id]. */
export const encodeCursor = (value: string, id: string) =>
  Buffer.from(JSON.stringify([value, id])).toString('base64url');

export function decodeCursor(cursor: string): [string, string] | null {
  try {
    const v: unknown = JSON.parse(Buffer.from(cursor, 'base64url').toString());
    return Array.isArray(v) && v.length === 2 && typeof v[0] === 'string' && idParam.safeParse(v[1]).success
      ? [v[0], v[1] as string]
      : null;
  } catch {
    return null;
  }
}
```

- [ ] **Step 3: `src/customers/customer-diff.ts`.**

```ts
import { customerFields, type CustomerField } from './customer.schemas.js';

export interface Change {
  field: CustomerField;
  from: unknown;
  to: unknown;
}

const FIELDS = Object.keys(customerFields) as CustomerField[];

/** Bank accounts on the timeline: the last 4 characters only. The admin event log keeps full values. */
export const maskAccount = (v: unknown) =>
  typeof v === 'string' && v ? (v.length > 4 ? `••••${v.slice(-4)}` : '••••') : null;

/** The fields `next` sets to a different value, for the UPDATED timeline entry. */
export function diff(prev: Record<string, unknown>, next: Record<string, unknown>): Change[] {
  return FIELDS.filter((f) => next[f] !== undefined && (next[f] ?? null) !== (prev[f] ?? null)).map((f) =>
    f === 'bankAccount'
      ? { field: f, from: maskAccount(prev[f]), to: maskAccount(next[f]) }
      : { field: f, from: prev[f] ?? null, to: next[f] ?? null },
  );
}
```

Run `npx vitest run src/customers`. Expected: PASS.

- [ ] **Step 4: `src/customers/customer-access.ts`.**

```ts
import type { AuthUser } from '../auth/auth-user.js';
import { AppError, ErrorCode } from '../common/errors.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { hasPermission } from '../rbac/permission.policy.js';
import type { Permission } from '../rbac/permissions.js';
import { scopeWhere } from '../rbac/scope.js';
import { filterWhere, type CustomerFilter, type CustomerView } from './customer.schemas.js';

export const customerNotFound = () => new AppError(404, ErrorCode.CUSTOMER_NOT_FOUND, 'Customer not found');
export const invalidStatus = (message = "Not possible in the customer's current status") =>
  new AppError(409, ErrorCode.INVALID_STATUS, message);

export function requirePermission(user: AuthUser, permission: Permission) {
  if (!hasPermission(user, permission)) throw new AppError(403, ErrorCode.FORBIDDEN, `This needs ${permission}`);
}

/** The data scope on the owner. An ownerless customer matches only data scope ALL (scopeWhere returns {}). */
export const inScope = (user: AuthUser) => scopeWhere(user) as Prisma.CustomerWhereInput;

const seesRecycled = (user: AuthUser) => hasPermission(user, 'customer.delete');
const activeInScope = (user: AuthUser): Prisma.CustomerWhereInput => ({ AND: [{ status: 'ACTIVE' }, inScope(user)] });

/** Every customer the user may open: ACTIVE in scope, all of the pool, RECYCLED in scope with customer.delete. */
export function visibleWhere(user: AuthUser): Prisma.CustomerWhereInput {
  return {
    OR: [
      activeInScope(user),
      { status: 'POOL' },
      ...(seesRecycled(user) ? [{ AND: [{ status: 'RECYCLED' as const }, inScope(user)] }] : []),
    ],
  };
}

export function viewWhere(user: AuthUser, view: CustomerView): Prisma.CustomerWhereInput {
  switch (view) {
    case 'active':
      return activeInScope(user);
    case 'pool':
      return { status: 'POOL' };
    case 'recycled':
      if (!seesRecycled(user)) throw new AppError(403, ErrorCode.FORBIDDEN, 'The Recycle Box needs customer.delete');
      return { AND: [{ status: 'RECYCLED' }, inScope(user)] };
    case 'starred':
      return { stars: { some: { userId: user.id } }, OR: [activeInScope(user), { status: 'POOL' }] };
  }
}

/** The list, count and export query. */
export const customerWhere = (user: AuthUser, f: CustomerFilter): Prisma.CustomerWhereInput => ({
  AND: [viewWhere(user, f.view), filterWhere(f)],
});

/** The customer if the user may open it; 404 otherwise, never 403, so ids don't reveal what exists. */
export async function findVisible(prisma: PrismaService, user: AuthUser, id: string) {
  const c = await prisma.base.customer.findFirst({
    where: { AND: [{ id }, visibleWhere(user)] },
    select: { id: true, status: true, ownerId: true },
  });
  if (!c) throw customerNotFound();
  return c;
}

/** Edits need an ACTIVE customer in scope. Pool and recycled customers are read-only: 409. */
export async function findEditable(prisma: PrismaService, user: AuthUser, id: string) {
  const c = await findVisible(prisma, user, id);
  if (c.status !== 'ACTIVE') throw invalidStatus('Pool and recycled customers are read-only');
  return c;
}

export async function requireActiveUser(prisma: PrismaService, id: string) {
  const u = await prisma.base.user.findFirst({ where: { id, status: 'ACTIVE' }, select: { id: true } });
  if (!u)
    throw new AppError(400, ErrorCode.INVALID_REFERENCE, 'The owner must be an active user', [
      { field: 'ownerId', message: 'Not an active user' },
    ]);
}

/** New customers get the first active Type by sort order: "Lead" unless an admin reorders the list. */
export async function defaultTypeId(prisma: PrismaService) {
  const v = await prisma.base.lookupValue.findFirst({
    where: { list: 'TYPE', isActive: true },
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    select: { id: true },
  });
  return v?.id ?? null;
}
```

- [ ] **Step 5: `src/customers/customers.service.ts`.**

```ts
import { Injectable } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { Page } from '../common/api-response.js';
import { AppError, ErrorCode } from '../common/errors.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { hasPermission } from '../rbac/permission.policy.js';
import {
  customerNotFound,
  customerWhere,
  defaultTypeId,
  findEditable,
  findVisible,
  inScope,
  invalidStatus,
  requireActiveUser,
  visibleWhere,
} from './customer-access.js';
import { diff } from './customer-diff.js';
import {
  decodeCursor,
  encodeCursor,
  SORTS,
  type CustomerCreate,
  type CustomerFilter,
  type CustomerListQuery,
  type CustomerUpdate,
} from './customer.schemas.js';

const NAME = { select: { id: true, name: true } } as const;
/** Internal columns: never in a response (code_number is a BigInt, which JSON can't carry). */
const OMIT = { codeNumber: true, nameKey: true, searchText: true, contactsText: true } as const;
const LOOKUPS = { typeId: 'TYPE', sourceId: 'SOURCE', gradeId: 'GRADE', businessTypeId: 'BUSINESS_TYPE' } as const;

const listSelect = (userId: string) =>
  ({
    id: true,
    code: true,
    name: true,
    countryCode: true,
    city: true,
    status: true,
    lastActivityAt: true,
    createdAt: true,
    codeNumber: true,
    nameKey: true,
    type: NAME,
    grade: NAME,
    owner: NAME,
    contacts: { where: { isPrimary: true }, select: { name: true }, take: 1 },
    stars: { where: { userId }, select: { userId: true } },
  }) satisfies Prisma.CustomerSelect;
type ListRow = Prisma.CustomerGetPayload<{ select: ReturnType<typeof listSelect> }>;

/** The list row (spec §4.1). */
const toRow = (r: ListRow) => ({
  id: r.id,
  code: r.code,
  name: r.name,
  type: r.type,
  grade: r.grade,
  countryCode: r.countryCode,
  city: r.city,
  owner: r.owner,
  primaryContact: r.contacts[0] ?? null,
  starred: r.stars.length > 0,
  status: r.status,
  lastActivityAt: r.lastActivityAt,
  createdAt: r.createdAt,
});

@Injectable()
export class CustomersService {
  constructor(private readonly prisma: PrismaService) {}

  /** Keyset paging: no OFFSET, no total. */
  async list(user: AuthUser, q: CustomerListQuery) {
    const sort = SORTS[q.sort];
    const where = [customerWhere(user, q)];
    if (q.cursor) {
      const c = decodeCursor(q.cursor);
      const after = c && sort.after(...c);
      if (!after) throw new AppError(400, ErrorCode.BAD_REQUEST, 'Invalid cursor');
      where.push(after);
    }
    const rows = await this.prisma.base.customer.findMany({
      where: { AND: where },
      orderBy: sort.orderBy,
      take: q.limit + 1,
      select: listSelect(user.id),
    });
    const page = rows.slice(0, q.limit);
    const last = page.at(-1);
    return new Page(page.map(toRow), rows.length > q.limit && last ? encodeCursor(sort.value(last), last.id) : null);
  }

  async count(user: AuthUser, f: CustomerFilter) {
    return { count: await this.prisma.base.customer.count({ where: customerWhere(user, f) }) };
  }

  get(user: AuthUser, id: string) {
    return this.detail(user.id, { AND: [{ id }, visibleWhere(user)] });
  }

  /** Owner = creator, unless `ownerId` names another active user, which needs customer.transfer_pool. */
  async create(user: AuthUser, input: CustomerCreate) {
    const { ownerId = user.id, ...fields } = input;
    if (ownerId !== user.id) {
      if (!hasPermission(user, 'customer.transfer_pool'))
        throw new AppError(403, ErrorCode.FORBIDDEN, 'Choosing another owner needs customer.transfer_pool');
      await requireActiveUser(this.prisma, ownerId);
    }
    await this.checkLookups(fields);
    const typeId = fields.typeId !== undefined ? fields.typeId : await defaultTypeId(this.prisma);
    const { id } = await this.prisma.tx(async (tx) => {
      const c = await tx.customer.create({
        data: { ...fields, typeId, ownerId, createdById: user.id },
        select: { id: true },
      });
      await tx.customerEvent.create({ data: { customerId: c.id, actorId: user.id, kind: 'CREATED' } });
      return c;
    });
    // Not through get(): the creator may have handed it to someone outside their own scope.
    return this.detail(user.id, { id });
  }

  async update(user: AuthUser, id: string, input: CustomerUpdate) {
    await findEditable(this.prisma, user, id);
    const prev = await this.prisma.base.customer.findUniqueOrThrow({ where: { id }, omit: OMIT });
    const changes = diff(prev, input);
    if (changes.length) {
      const data = Object.fromEntries(changes.map((c) => [c.field, input[c.field]]));
      await this.checkLookups(data);
      await this.prisma.tx(async (tx) => {
        // Guarded: a release, transfer or recycle since findEditable() wins.
        const { count } = await tx.customer.updateMany({
          where: { AND: [{ id, status: 'ACTIVE' }, inScope(user)] },
          data: data as Prisma.CustomerUncheckedUpdateManyInput,
        });
        if (!count) throw invalidStatus('The customer changed meanwhile; reload it');
        await tx.customerEvent.create({
          data: { customerId: id, actorId: user.id, kind: 'UPDATED', meta: { changes } as unknown as Prisma.InputJsonObject },
        });
      });
    }
    return this.detail(user.id, { id });
  }

  /** Personal favourites, idempotent. Not audited: the plain client. */
  async star(user: AuthUser, id: string, starred: boolean) {
    await findVisible(this.prisma, user, id);
    if (starred)
      await this.prisma.base.customerStar.createMany({ data: [{ userId: user.id, customerId: id }], skipDuplicates: true });
    else await this.prisma.base.customerStar.deleteMany({ where: { userId: user.id, customerId: id } });
    return { starred };
  }

  /** The full record: contacts primary first, dropdown and user names, the caller's star. */
  private async detail(userId: string, where: Prisma.CustomerWhereInput) {
    const c = await this.prisma.base.customer.findFirst({
      where,
      omit: OMIT,
      include: {
        type: NAME,
        source: NAME,
        grade: NAME,
        businessType: NAME,
        owner: NAME,
        createdBy: NAME,
        contacts: { orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }], omit: { customerId: true } },
        stars: { where: { userId }, select: { userId: true } },
      },
    });
    if (!c) throw customerNotFound();
    const { stars, ...customer } = c;
    return { ...customer, starred: stars.length > 0 };
  }

  /** Each dropdown id must be an active value of its own list: 400 INVALID_REFERENCE. */
  private async checkLookups(fields: Record<string, unknown>) {
    const wanted = (Object.keys(LOOKUPS) as (keyof typeof LOOKUPS)[]).flatMap((field) => {
      const id = fields[field];
      return typeof id === 'string' ? [{ field, id, list: LOOKUPS[field] }] : [];
    });
    if (!wanted.length) return;
    const found = await this.prisma.base.lookupValue.findMany({
      where: { id: { in: wanted.map((w) => w.id) }, isActive: true },
      select: { id: true, list: true },
    });
    const bad = wanted.filter((w) => !found.some((v) => v.id === w.id && v.list === w.list));
    if (bad.length)
      throw new AppError(
        400,
        ErrorCode.INVALID_REFERENCE,
        'Some dropdown values are not valid',
        bad.map((b) => ({ field: b.field, message: `Not an active value of the ${b.list} list` })),
      );
  }
}
```

- [ ] **Step 6: `src/customers/customers.controller.ts`.** It holds Task 4's list, count and star routes too, so the route order is fixed in one place:

```ts
import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { ApiCookieAuth } from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth-user.js';
import { RequirePermission } from '../rbac/permission.policy.js';
import {
  customerCreateSchema,
  customerFilterSchema,
  customerListSchema,
  customerUpdateSchema,
  idParam,
} from './customer.schemas.js';
import type { CustomerCreate, CustomerFilter, CustomerListQuery, CustomerUpdate } from './customer.schemas.js';
import { CustomersService } from './customers.service.js';

@ApiCookieAuth()
@Controller('customers')
export class CustomersController {
  constructor(private readonly customers: CustomersService) {}

  @Get()
  @RequirePermission('customer.read')
  list(@Query({ schema: customerListSchema }) q: CustomerListQuery, @CurrentUser() user: AuthUser) {
    return this.customers.list(user, q);
  }

  /** Declared before ':id', so "count" is never read as an id. */
  @Get('count')
  @RequirePermission('customer.read')
  count(@Query({ schema: customerFilterSchema }) f: CustomerFilter, @CurrentUser() user: AuthUser) {
    return this.customers.count(user, f);
  }

  @Post()
  @RequirePermission('customer.create')
  create(@Body({ schema: customerCreateSchema }) body: CustomerCreate, @CurrentUser() user: AuthUser) {
    return this.customers.create(user, body);
  }

  @Get(':id')
  @RequirePermission('customer.read')
  get(@Param('id', { schema: idParam }) id: string, @CurrentUser() user: AuthUser) {
    return this.customers.get(user, id);
  }

  @Patch(':id')
  @RequirePermission('customer.update')
  update(
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: customerUpdateSchema }) body: CustomerUpdate,
    @CurrentUser() user: AuthUser,
  ) {
    return this.customers.update(user, id, body);
  }

  @Put(':id/star')
  @RequirePermission('customer.read')
  star(@Param('id', { schema: idParam }) id: string, @CurrentUser() user: AuthUser) {
    return this.customers.star(user, id, true);
  }

  @Delete(':id/star')
  @RequirePermission('customer.read')
  unstar(@Param('id', { schema: idParam }) id: string, @CurrentUser() user: AuthUser) {
    return this.customers.star(user, id, false);
  }
}
```

In `src/customers/customers.module.ts`, add `CustomersController` after `CustomerCodeController` in `controllers`, and `CustomersService` to `providers`.

- [ ] **Step 7: e2e.** Add to `test/phase3.e2e-spec.ts`, after the `customer code settings` block:

```ts
  describe('customers: create, read, edit', () => {
    it('only a name is needed: next code, type Lead, owner = creator, CREATED on the timeline, INSERT in the event log', async () => {
      const { preview } = (await as(adminCookie).get('/settings/customer-code')).body.data;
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
      for (const internal of ['codeNumber', 'nameKey', 'searchText', 'contactsText']) expect(c).not.toHaveProperty(internal);
      expect(await prisma.base.customerEvent.findMany({ where: { customerId: c.id } })).toMatchObject([
        { kind: 'CREATED', actorId: salesId },
      ]);
      expect(await lastAudit({ entity: 'customers', entityId: c.id, action: 'INSERT' })).toMatchObject({ actorId: salesId });
    });

    it('20 parallel creates get 20 different codes', async () => {
      const made = await Promise.all(Array.from({ length: 20 }, (_, i) => create(salesCookie, { name: `Parallel ${i}` })));
      expect(new Set(made.map((c) => c.code)).size).toBe(20);
    });

    it('a format change applies to new customers only; the number grows past minDigits', async () => {
      const first = await create(salesCookie, { name: 'Before Format' });
      const { nextNumber } = (await as(adminCookie).get('/settings/customer-code')).body.data;
      const to = nextNumber + 100_000;
      await as(adminCookie).patch('/settings/customer-code', { prefix: 'TY', minDigits: 4, nextNumber: to }).expect(200);
      expect((await create(salesCookie, { name: 'After Format' })).code).toBe(`TY${to}`);
      expect((await as(salesCookie).get(`/customers/${first.id}`).expect(200)).body.data.code).toBe(first.code);
      await as(adminCookie).patch('/settings/customer-code', { prefix: 'CUST-' }).expect(200);
    });

    it('validates fields and dropdown references', async () => {
      expect(errorOf(await as(salesCookie).post('/customers', { name: ' ' }).expect(400))).toBe('VALIDATION_ERROR');
      expect(errorOf(await as(salesCookie).post('/customers', { name: 'X', countryCode: 'XX' }).expect(400))).toBe('VALIDATION_ERROR');
      const source = await prisma.base.lookupValue.findFirst({ where: { list: 'SOURCE' } });
      const res = await as(salesCookie).post('/customers', { name: 'X', typeId: source.id }).expect(400);
      expect(errorOf(res)).toBe('INVALID_REFERENCE');
      expect(res.body.details).toEqual([{ field: 'typeId', message: expect.any(String) }]);
      expect(errorOf(await as(viewerCookie).post('/customers', { name: 'X' }).expect(403))).toBe('FORBIDDEN');
    });

    it('an owner other than the creator must be an active user', async () => {
      expect((await create(adminCookie, { name: 'For Sales', ownerId: salesId })).owner.id).toBe(salesId);
      const nobody = '00000000-0000-4000-8000-000000000000';
      expect(errorOf(await as(adminCookie).post('/customers', { name: 'X', ownerId: nobody }).expect(400))).toBe('INVALID_REFERENCE');
    });

    it("another salesperson's customer is a 404, not a 403; an admin sees it", async () => {
      const c = await create(salesCookie, { name: 'Private Co' });
      expect(errorOf(await as(otherCookie).get(`/customers/${c.id}`).expect(404))).toBe('CUSTOMER_NOT_FOUND');
      expect(errorOf(await as(otherCookie).patch(`/customers/${c.id}`, { city: 'Pune' }).expect(404))).toBe('CUSTOMER_NOT_FOUND');
      await as(adminCookie).get(`/customers/${c.id}`).expect(200);
    });

    it('edits put the changed fields on the timeline, bank account masked; the event log keeps the full value', async () => {
      const c = await create(salesCookie, { name: 'Edit Co', city: 'Surat', bankAccount: '001122334455' });
      const res = await as(salesCookie)
        .patch(`/customers/${c.id}`, { name: 'Edit Co', city: 'Pune', bankAccount: '998877665544' })
        .expect(200);
      expect(res.body.data).toMatchObject({ city: 'Pune', bankAccount: '998877665544' });
      const updated = await prisma.base.customerEvent.findFirst({ where: { customerId: c.id, kind: 'UPDATED' } });
      expect(updated.meta).toEqual({
        changes: [
          { field: 'city', from: 'Surat', to: 'Pune' },
          { field: 'bankAccount', from: '••••4455', to: '••••5544' },
        ],
      });
      expect(await lastAudit({ entity: 'customers', entityId: c.id, action: 'UPDATE' })).toMatchObject({
        actorId: salesId,
        after: { city: 'Pune', bank_account: '998877665544' },
      });
      expect(errorOf(await as(viewerCookie).patch(`/customers/${c.id}`, { city: 'X' }).expect(403))).toBe('FORBIDDEN');
    });
  });
```

- [ ] **Step 8: Verify and commit.** Run `npx tsc --noEmit && npm run lint && npx vitest run` and the e2e suite. Expected: all pass.

```bash
git add src/customers test/phase3.e2e-spec.ts
git commit -m "feat(server): customers - create with auto code and default type, detail, edit with timeline diff"
```

---

### Task 4: List, search, count, stars

**Files:**
- Modify: `test/harness.ts`, `test/phase3.e2e-spec.ts`

**Interfaces:**
- Consumes: `CustomersService.{list, count, star}` and the routes from Task 3.
- Produces: `as(cookie).put(url, body?)` in the harness.

Task 3 wrote the code. This task proves the paths that matter at scale end to end: keyset paging per sort, search escaping and the data scope. If a test here fails, fix the Task 3 code, not the test.

- [ ] **Step 1: Harness `put`.** In `test/harness.ts`, add to the object `as()` returns, after `patch`:

```ts
  put: (url: string, body?: object) =>
    send(
      request(app.getHttpServer())
        .put(url)
        .set('Cookie', cookie)
        .set('Origin', WEB),
      headers,
    ).send(body),
```

- [ ] **Step 2: e2e.** Add to `test/phase3.e2e-spec.ts`, after the `customers: create, read, edit` block:

```ts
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
      expect(res.body.data.every((c: any) => c.owner.id === listerId)).toBe(true);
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
      expect((await as(adminCookie).get('/customers/count').expect(200)).body.data.count).toBeGreaterThan(30);
    });

    it.each(['newest', 'name', 'lastActivity'])('keyset paging by %s: no duplicates, no gaps', async (sort) => {
      const rows: any[] = [];
      let cursor: string | null = null;
      do {
        const res = await as(lister).get(`/customers?sort=${sort}&limit=7${cursor ? `&cursor=${cursor}` : ''}`).expect(200);
        rows.push(...res.body.data);
        cursor = res.body.meta.nextCursor;
      } while (cursor);
      expect(new Set(rows.map((r) => r.id)).size).toBe(30);
      if (sort === 'name') expect(rows.map((r) => r.name)).toEqual(mine.map((c) => c.name).sort());
    });

    it('search: partial code, phone fragments, digits only; LIKE wildcards are literal', async () => {
      const ids = async (q: string) =>
        (await as(lister).get(`/customers?q=${encodeURIComponent(q)}&limit=100`).expect(200)).body.data.map((c: any) => c.id);
      const target = mine[6];
      expect(await ids(target.code.slice(2))).toContain(target.id);
      expect(await ids('98765')).toEqual([target.id]);
      expect(await ids('9876543210')).toEqual([target.id]);
      expect(await ids('98765 43210')).toEqual([target.id]);
      expect(await ids('lst 0')).toHaveLength(9);
      expect(await ids('%%%')).toEqual([]);
      expect(await ids('___')).toEqual([]);
      expect(errorOf(await as(lister).get('/customers?q=ab').expect(400))).toBe('VALIDATION_ERROR');
    });

    it('filters combine with search, and count takes the same filters', async () => {
      const prospect = await typeId('Prospect');
      expect((await as(lister).get(`/customers?q=lst&typeId=${prospect}&limit=100`).expect(200)).body.data).toHaveLength(10);
      expect((await as(lister).get(`/customers/count?q=lst&typeId=${prospect}`).expect(200)).body.data).toEqual({ count: 10 });
    });

    it('a tampered cursor is a 400', async () => {
      expect(errorOf(await as(lister).get('/customers?cursor=abc').expect(400))).toBe('BAD_REQUEST');
    });

    it('stars are personal and idempotent; the starred view lists them', async () => {
      const c = mine[0];
      for (let i = 0; i < 2; i++)
        expect((await as(lister).put(`/customers/${c.id}/star`).expect(200)).body.data).toEqual({ starred: true });
      expect((await as(lister).get('/customers?view=starred').expect(200)).body.data.map((r: any) => r.id)).toEqual([c.id]);
      expect((await as(lister).get(`/customers/${c.id}`)).body.data.starred).toBe(true);
      expect((await as(adminCookie).get(`/customers/${c.id}`)).body.data.starred).toBe(false);
      await as(lister).delete(`/customers/${c.id}/star`).expect(200);
      expect((await as(lister).get('/customers?view=starred')).body.data).toEqual([]);
      expect(errorOf(await as(otherCookie).put(`/customers/${c.id}/star`).expect(404))).toBe('CUSTOMER_NOT_FOUND');
    });

    it('the Recycle Box view needs customer.delete', async () => {
      expect(errorOf(await as(viewerCookie).get('/customers?view=recycled').expect(403))).toBe('FORBIDDEN');
    });
  });
```

- [ ] **Step 3: Verify and commit.** Run `npx tsc --noEmit && npm run lint` and the e2e suite. Expected: all pass.

```bash
git add test
git commit -m "test(server): customer list - scope, keyset paging per sort, trigram search, filters, count, stars"
```

---

### Task 5: Pool, transfer, Recycle Box, bulk, daily purge

**Files:**
- Create: `src/customers/customer-state.service.ts`, `src/customers/customer-actions.controller.ts`, `src/customers/customer-purge.job.ts`
- Modify: `src/customers/customers.module.ts`, `src/settings/company-settings.service.ts`, `test/phase3.e2e-spec.ts`

**Interfaces:**
- Consumes: `inScope`, `findVisible`, `requireActiveUser`, `requirePermission`, `invalidStatus`, `customerNotFound` (Task 3); `Tx` from `prisma.service.ts`.
- Produces:
  - `CustomerStateService.{bulk(user, input) → { done, skipped }, one(user, action, id, ownerId?), claim(user, id), destroy(user, id)}`
  - `bulkSchema`, `transferSchema`, `BULK_ACTIONS`
  - `CustomerPurgeJob.run(): Promise<number>` (rows deleted)
  - `PATCH /settings` accepts `recycleRetentionDays` (1–365).
  - Routes: `POST /customers/bulk`, `POST /customers/:id/{transfer,release,claim,restore}`, `DELETE /customers/:id` (to the Recycle Box), `DELETE /customers/:id/permanent`.

- [ ] **Step 1: Retention setting.** In `src/settings/company-settings.service.ts`, add to `companySettingsSchema` after `timezone`:

```ts
  recycleRetentionDays: z.number().int().min(1).max(365).optional(),
```

- [ ] **Step 2: `src/customers/customer-state.service.ts`.**

```ts
import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth-user.js';
import { AppError, ErrorCode } from '../common/errors.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { CustomerEventKind } from '../generated/prisma/enums.js';
import { PrismaService, type Tx } from '../prisma/prisma.service.js';
import type { Permission } from '../rbac/permissions.js';
import {
  customerNotFound,
  findVisible,
  inScope,
  invalidStatus,
  requireActiveUser,
  requirePermission,
} from './customer-access.js';

export const BULK_ACTIONS = ['transfer', 'release', 'recycle', 'restore'] as const;
type Action = (typeof BULK_ACTIONS)[number];
const NEEDS: Record<Action, Permission> = {
  transfer: 'customer.transfer_pool',
  release: 'customer.transfer_pool',
  recycle: 'customer.delete',
  restore: 'customer.delete',
};

export const transferSchema = z.object({ ownerId: z.uuid() });
export const bulkSchema = z
  .object({
    action: z.enum(BULK_ACTIONS),
    ids: z.array(z.uuid()).min(1).max(1000),
    ownerId: z.uuid().optional(),
  })
  .refine((b) => b.action !== 'transfer' || b.ownerId, { message: 'Required for transfer', path: ['ownerId'] });
export type BulkInput = z.infer<typeof bulkSchema>;

/**
 * Status changes. Each is a guarded UPDATE (expected status + data scope) with its timeline rows,
 * in one transaction: of two racing requests, one changes the row and the other changes nothing.
 */
@Injectable()
export class CustomerStateService {
  constructor(private readonly prisma: PrismaService) {}

  /** Ids out of scope or in the wrong status are skipped, not errors. */
  async bulk(user: AuthUser, input: BulkInput) {
    const ids = [...new Set(input.ids)];
    const done = await this.run(user, input.action, ids, input.ownerId);
    return { done: done.length, skipped: ids.length - done.length };
  }

  /** One customer: 404 when the user can't see it, 409 when its status doesn't allow the action. */
  async one(user: AuthUser, action: Action, id: string, ownerId?: string) {
    if ((await this.run(user, action, [id], ownerId)).length) return;
    await findVisible(this.prisma, user, id);
    throw invalidStatus();
  }

  /** Anyone with customer.update may claim a pool customer; the first claim wins. */
  async claim(user: AuthUser, id: string) {
    const now = new Date();
    const claimed = await this.prisma.tx(async (tx) => {
      const rows = await tx.customer.updateManyAndReturn({
        where: { id, status: 'POOL' },
        data: { status: 'ACTIVE', ownerId: user.id, statusChangedAt: now, lastActivityAt: now },
        select: { id: true },
      });
      return (await this.events(tx, user, rows, 'CLAIMED')).length > 0;
    });
    if (claimed) return;
    // Lost the race, or never in the pool. Pool customers are public, so "already claimed" reveals nothing.
    const c = await this.prisma.base.customer.findUnique({ where: { id }, select: { status: true } });
    if (c?.status === 'ACTIVE') throw new AppError(409, ErrorCode.ALREADY_CLAIMED, 'Someone else claimed this customer first');
    throw customerNotFound();
  }

  /** Delete forever: Recycle Box customers only, data scope ALL only. Contacts, events and stars cascade. */
  async destroy(user: AuthUser, id: string) {
    if (user.role.dataScope !== 'ALL')
      throw new AppError(403, ErrorCode.FORBIDDEN, 'Deleting forever needs access to all customers');
    const { count } = await this.prisma.db.customer.deleteMany({ where: { id, status: 'RECYCLED' } });
    if (count) return;
    await findVisible(this.prisma, user, id);
    throw invalidStatus('Only customers in the Recycle Box can be deleted forever');
  }

  /** The guarded update(s) and their timeline rows. Returns the ids that changed. */
  private async run(user: AuthUser, action: Action, ids: string[], ownerId?: string): Promise<string[]> {
    requirePermission(user, NEEDS[action]);
    if (action === 'transfer') {
      if (!ownerId)
        throw new AppError(400, ErrorCode.VALIDATION_ERROR, 'Some fields are invalid', [
          { field: 'ownerId', message: 'Required for transfer' },
        ]);
      await requireActiveUser(this.prisma, ownerId);
    }
    const now = new Date();
    const mine = (status: Prisma.CustomerWhereInput['status']): Prisma.CustomerWhereInput => ({
      AND: [{ id: { in: ids }, status }, inScope(user)],
    });
    return this.prisma.tx(async (tx) => {
      switch (action) {
        case 'transfer':
        case 'release': {
          // ponytail: the previous owners are read just before the guarded update; a change in
          // between only skews the timeline's "from". Lock the rows if that ever matters.
          const before = await tx.customer.findMany({ where: mine('ACTIVE'), select: { id: true, ownerId: true } });
          const from = new Map(before.map((b) => [b.id, b.ownerId]));
          const rows = await tx.customer.updateManyAndReturn({
            where: { AND: [mine('ACTIVE'), { id: { in: [...from.keys()] } }] },
            data:
              action === 'transfer'
                ? { ownerId, lastActivityAt: now }
                : { status: 'POOL', ownerId: null, statusChangedAt: now },
            select: { id: true },
          });
          return action === 'transfer'
            ? this.events(tx, user, rows, 'OWNER_CHANGED', (id) => ({ fromOwnerId: from.get(id) ?? null, toOwnerId: ownerId! }))
            : this.events(tx, user, rows, 'RELEASED', (id) => ({ fromOwnerId: from.get(id) ?? null }));
        }
        case 'recycle': {
          // The owner is kept, so a restore can give the customer back.
          const rows = await tx.customer.updateManyAndReturn({
            where: mine({ in: ['ACTIVE', 'POOL'] }),
            data: { status: 'RECYCLED', statusChangedAt: now },
            select: { id: true },
          });
          return this.events(tx, user, rows, 'RECYCLED');
        }
        case 'restore': {
          // Back to the owner while they are still active; otherwise to the pool.
          const toOwner = await tx.customer.updateManyAndReturn({
            where: { AND: [mine('RECYCLED'), { owner: { status: 'ACTIVE' } }] },
            data: { status: 'ACTIVE', statusChangedAt: now },
            select: { id: true },
          });
          const toPool = await tx.customer.updateManyAndReturn({
            where: mine('RECYCLED'),
            data: { status: 'POOL', ownerId: null, statusChangedAt: now },
            select: { id: true },
          });
          return [
            ...(await this.events(tx, user, toOwner, 'RESTORED', () => ({ to: 'ACTIVE' }))),
            ...(await this.events(tx, user, toPool, 'RESTORED', () => ({ to: 'POOL' }))),
          ];
        }
      }
    });
  }

  /** One multi-row insert of timeline rows; returns the ids. */
  private async events(
    tx: Tx,
    user: AuthUser,
    rows: { id: string }[],
    kind: CustomerEventKind,
    meta?: (id: string) => Prisma.InputJsonObject,
  ) {
    const ids = rows.map((r) => r.id);
    if (ids.length)
      await tx.customerEvent.createMany({
        data: ids.map((customerId) => ({ customerId, actorId: user.id, kind, meta: meta?.(customerId) })),
      });
    return ids;
  }
}
```

- [ ] **Step 3: `src/customers/customer-actions.controller.ts`.**

```ts
import { Body, Controller, Delete, HttpCode, Param, Post } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { ApiCookieAuth } from '@nestjs/swagger';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth-user.js';
import { RequirePermission } from '../rbac/permission.policy.js';
import { idParam } from './customer.schemas.js';
import { bulkSchema, CustomerStateService, transferSchema } from './customer-state.service.js';
import type { BulkInput } from './customer-state.service.js';
import { CustomersService } from './customers.service.js';

@ApiCookieAuth()
@Controller('customers')
export class CustomerActionsController {
  constructor(
    private readonly state: CustomerStateService,
    private readonly customers: CustomersService,
  ) {}

  /** Each action checks its own permission (403); the route only needs a customer user. */
  @Post('bulk')
  @HttpCode(200)
  @RequirePermission('customer.read')
  bulk(@Body({ schema: bulkSchema }) body: BulkInput, @CurrentUser() user: AuthUser) {
    return this.state.bulk(user, body);
  }

  @Post(':id/transfer')
  @HttpCode(200)
  @RequirePermission('customer.transfer_pool')
  async transfer(
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: transferSchema }) body: z.infer<typeof transferSchema>,
    @CurrentUser() user: AuthUser,
  ) {
    await this.state.one(user, 'transfer', id, body.ownerId);
  }

  @Post(':id/release')
  @HttpCode(200)
  @RequirePermission('customer.transfer_pool')
  async release(@Param('id', { schema: idParam }) id: string, @CurrentUser() user: AuthUser) {
    await this.state.one(user, 'release', id);
  }

  /** Returns the customer, now the caller's. */
  @Post(':id/claim')
  @HttpCode(200)
  @RequirePermission('customer.update')
  async claim(@Param('id', { schema: idParam }) id: string, @CurrentUser() user: AuthUser) {
    await this.state.claim(user, id);
    return this.customers.get(user, id);
  }

  /** To the Recycle Box. */
  @Delete(':id')
  @RequirePermission('customer.delete')
  async recycle(@Param('id', { schema: idParam }) id: string, @CurrentUser() user: AuthUser) {
    await this.state.one(user, 'recycle', id);
  }

  @Post(':id/restore')
  @HttpCode(200)
  @RequirePermission('customer.delete')
  async restore(@Param('id', { schema: idParam }) id: string, @CurrentUser() user: AuthUser) {
    await this.state.one(user, 'restore', id);
  }

  @Delete(':id/permanent')
  @RequirePermission('customer.delete')
  async destroy(@Param('id', { schema: idParam }) id: string, @CurrentUser() user: AuthUser) {
    await this.state.destroy(user, id);
  }
}
```

- [ ] **Step 4: `src/customers/customer-purge.job.ts`.**

```ts
import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service.js';

const BATCH = 1000;

/** Daily: customers in the Recycle Box longer than the retention are deleted for good. */
@Injectable()
export class CustomerPurgeJob {
  private readonly logger = new Logger(CustomerPurgeJob.name);

  constructor(private readonly prisma: PrismaService) {}

  /** Returns how many customers were deleted. The plain client: the audit trigger records SYSTEM. */
  @Cron('30 3 * * *')
  async run(): Promise<number> {
    let total = 0;
    try {
      for (;;) {
        const n = await this.prisma.base.$executeRaw`
          DELETE FROM customers WHERE id IN (
            SELECT id FROM customers
             WHERE status = 'RECYCLED'::"CustomerStatus"
               AND status_changed_at < now() - make_interval(days =>
                     (SELECT recycle_retention_days FROM company_settings WHERE id = 1))
             LIMIT ${BATCH})`;
        total += n;
        if (n < BATCH) break;
      }
    } catch (err) {
      this.logger.error('customer purge failed', err);
    }
    return total;
  }
}
```

In `src/customers/customers.module.ts`:

- add `CustomerActionsController` to `controllers`, before `CustomersController`;
- add `CustomerStateService` and `CustomerPurgeJob` to `providers`.

- [ ] **Step 5: e2e.** Add to `test/phase3.e2e-spec.ts`, after the `list, search, count, stars` block:

```ts
  describe('pool, transfer, Recycle Box, bulk, purge', () => {
    const events = (customerId: string) =>
      prisma.base.customerEvent.findMany({ where: { customerId }, orderBy: { id: 'asc' } });

    it('release: public and read-only until claimed; of two racing claims one wins', async () => {
      const c = await create(salesCookie, { name: 'Pool Co' });
      await as(salesCookie).post(`/customers/${c.id}/release`).expect(200);
      expect((await as(otherCookie).get(`/customers/${c.id}`).expect(200)).body.data).toMatchObject({ status: 'POOL', owner: null });
      expect((await as(otherCookie).get('/customers?view=pool&limit=100')).body.data.map((r: any) => r.id)).toContain(c.id);
      expect(errorOf(await as(salesCookie).patch(`/customers/${c.id}`, { city: 'X' }).expect(409))).toBe('INVALID_STATUS');

      const [a, b] = await Promise.all([
        as(salesCookie).post(`/customers/${c.id}/claim`),
        as(otherCookie).post(`/customers/${c.id}/claim`),
      ]);
      expect([a.status, b.status].sort()).toEqual([200, 409]);
      expect(errorOf(a.status === 409 ? a : b)).toBe('ALREADY_CLAIMED');
      expect((a.status === 200 ? a : b).body.data).toMatchObject({ status: 'ACTIVE' });
      const timeline = await events(c.id);
      expect(timeline.map((e: any) => e.kind)).toEqual(['CREATED', 'RELEASED', 'CLAIMED']);
      expect(timeline[1].meta).toEqual({ fromOwnerId: salesId });
    });

    it('transfer: to an active user, on the timeline; the old owner loses sight', async () => {
      const c = await create(salesCookie, { name: 'Transfer Co' });
      await as(salesCookie).post(`/customers/${c.id}/transfer`, { ownerId: otherId }).expect(200);
      expect((await as(otherCookie).get(`/customers/${c.id}`).expect(200)).body.data.owner.id).toBe(otherId);
      await as(salesCookie).get(`/customers/${c.id}`).expect(404);
      expect((await events(c.id)).at(-1)).toMatchObject({
        kind: 'OWNER_CHANGED',
        actorId: salesId,
        meta: { fromOwnerId: salesId, toOwnerId: otherId },
      });
      const nobody = '00000000-0000-4000-8000-000000000000';
      expect(errorOf(await as(otherCookie).post(`/customers/${c.id}/transfer`, { ownerId: nobody }).expect(400))).toBe('INVALID_REFERENCE');
      expect(errorOf(await as(viewerCookie).post(`/customers/${c.id}/transfer`, { ownerId: salesId }).expect(403))).toBe('FORBIDDEN');
    });

    it('Recycle Box: delete moves it there; restore gives it back to its owner or, if they left, to the pool', async () => {
      const c = await create(salesCookie, { name: 'Recycle Co' });
      expect(errorOf(await as(salesCookie).delete(`/customers/${c.id}`).expect(403))).toBe('FORBIDDEN');
      await as(adminCookie).delete(`/customers/${c.id}`).expect(200);
      await as(salesCookie).get(`/customers/${c.id}`).expect(404);
      expect((await as(adminCookie).get('/customers?view=recycled&limit=100')).body.data.map((r: any) => r.id)).toContain(c.id);
      await as(adminCookie).post(`/customers/${c.id}/restore`).expect(200);
      expect((await as(salesCookie).get(`/customers/${c.id}`).expect(200)).body.data).toMatchObject({ status: 'ACTIVE', owner: { id: salesId } });

      const leaverId = await createUser('leaver@topcity.test', roles.Salesperson!.id);
      const d = await create(adminCookie, { name: 'Leaver Co', ownerId: leaverId });
      await as(adminCookie).delete(`/customers/${d.id}`).expect(200);
      await prisma.base.user.update({ where: { id: leaverId }, data: { status: 'DISABLED' } });
      await as(adminCookie).post(`/customers/${d.id}/restore`).expect(200);
      expect((await as(adminCookie).get(`/customers/${d.id}`)).body.data).toMatchObject({ status: 'POOL', owner: null });
      expect((await events(d.id)).map((e: any) => [e.kind, e.meta])).toEqual([
        ['CREATED', null],
        ['RECYCLED', null],
        ['RESTORED', { to: 'POOL' }],
      ]);
      expect(errorOf(await as(adminCookie).post(`/customers/${d.id}/restore`).expect(409))).toBe('INVALID_STATUS');
    });

    it('delete forever: Recycle Box only, data scope ALL only', async () => {
      await createUser('manager@topcity.test', roles.Manager!.id);
      const manager = await login('manager@topcity.test', 'user-password');
      const c = await create(manager, { name: 'Forever Co' });
      expect(errorOf(await as(adminCookie).delete(`/customers/${c.id}/permanent`).expect(409))).toBe('INVALID_STATUS');
      await as(manager).delete(`/customers/${c.id}`).expect(200);
      expect(errorOf(await as(manager).delete(`/customers/${c.id}/permanent`).expect(403))).toBe('FORBIDDEN');
      await as(adminCookie).delete(`/customers/${c.id}/permanent`).expect(200);
      expect(await prisma.base.customer.findUnique({ where: { id: c.id } })).toBeNull();
      expect(await prisma.base.customerEvent.count({ where: { customerId: c.id } })).toBe(0);
    });

    it('bulk: out-of-scope and wrong-status ids are skipped; each action keeps its permission', async () => {
      const a = await create(salesCookie, { name: 'Bulk A' });
      const b = await create(salesCookie, { name: 'Bulk B' });
      const theirs = await create(otherCookie, { name: 'Bulk C' });
      const bulk = (cookie: string, body: object) => as(cookie).post('/customers/bulk', body);
      expect((await bulk(salesCookie, { action: 'release', ids: [a.id, b.id, theirs.id] }).expect(200)).body.data).toEqual({ done: 2, skipped: 1 });
      expect((await bulk(salesCookie, { action: 'release', ids: [a.id] }).expect(200)).body.data).toEqual({ done: 0, skipped: 1 });
      expect(errorOf(await bulk(salesCookie, { action: 'recycle', ids: [theirs.id] }).expect(403))).toBe('FORBIDDEN');
      expect(errorOf(await bulk(adminCookie, { action: 'transfer', ids: [theirs.id] }).expect(400))).toBe('VALIDATION_ERROR');
      expect((await bulk(adminCookie, { action: 'transfer', ids: [theirs.id], ownerId: salesId }).expect(200)).body.data).toEqual({ done: 1, skipped: 0 });
    });

    it('the daily purge deletes Recycle Box customers past the retention, nothing else', async () => {
      const { CustomerPurgeJob } = await import('../src/customers/customer-purge.job.js');
      const job = app.get(CustomerPurgeJob);
      const old = await create(adminCookie, { name: 'Purge Old' });
      const recent = await create(adminCookie, { name: 'Purge Recent' });
      await as(adminCookie).post('/customers/bulk', { action: 'recycle', ids: [old.id, recent.id] }).expect(200);
      await prisma.base.$executeRaw`UPDATE customers SET status_changed_at = now() - interval '31 days' WHERE id = ${old.id}::uuid`;
      await as(adminCookie).patch('/settings', { recycleRetentionDays: 60 }).expect(200);
      expect(await job.run()).toBe(0);
      await as(adminCookie).patch('/settings', { recycleRetentionDays: 30 }).expect(200);
      expect(await job.run()).toBe(1);
      expect(await prisma.base.customer.findUnique({ where: { id: old.id } })).toBeNull();
      expect(await prisma.base.customer.findUnique({ where: { id: recent.id } })).not.toBeNull();
      expect(await lastAudit({ entity: 'customers', entityId: old.id, action: 'DELETE' })).toMatchObject({ actorType: 'SYSTEM' });
    });
  });
```

- [ ] **Step 6: Verify and commit.** Run `npx tsc --noEmit && npm run lint && npx vitest run` and the e2e suite. Expected: all pass.

```bash
git add src/customers src/settings/company-settings.service.ts test/phase3.e2e-spec.ts
git commit -m "feat(server): customer statuses - release, claim, transfer, Recycle Box, restore, delete forever, bulk, daily purge"
```

---

### Task 6: Contacts and timeline

**Files:**
- Create: `src/customers/customer-contacts.service.ts`, `src/customers/customer-contacts.controller.ts`, `src/customers/customer-timeline.service.ts`, `src/customers/customer-timeline.controller.ts`
- Modify: `src/customers/customers.module.ts`, `test/phase3.e2e-spec.ts`

**Interfaces:**
- Consumes: `findVisible`, `findEditable`, `text`, `email`, `phone`, `idParam` (Task 3); `Page`.
- Produces:
  - `GET|POST /customers/:id/contacts`, `PATCH|DELETE /customers/:id/contacts/:contactId`
  - `GET /customers/:id/events?cursor&limit`, `POST /customers/:id/notes`, `PATCH|DELETE /customers/:id/notes/:eventId`
  - Contact changes are `UPDATED` events with `meta: { contact: { action: 'added' | 'changed' | 'removed', name } }`.

- [ ] **Step 1: `src/customers/customer-contacts.service.ts`.**

```ts
import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth-user.js';
import { AppError, ErrorCode } from '../common/errors.js';
import { PrismaService, type Tx } from '../prisma/prisma.service.js';
import { findEditable, findVisible } from './customer-access.js';
import { email, phone, text } from './customer.schemas.js';

export const contactSchema = z.object({
  name: z.string().trim().min(1, 'Required').max(200),
  title: text(100),
  email,
  phone,
  mobile: phone,
  isPrimary: z.boolean().optional(),
});
/** `isPrimary: true` moves the primary here. It is never unset directly: choose another contact instead. */
export const contactUpdateSchema = contactSchema.partial().extend({ isPrimary: z.literal(true).optional() });
export type ContactInput = z.infer<typeof contactSchema>;
export type ContactUpdate = z.infer<typeof contactUpdateSchema>;

const OMIT = { omit: { customerId: true } } as const;
const ORDER = [{ isPrimary: 'desc' as const }, { createdAt: 'asc' as const }];

/** At most one primary per customer (a partial unique index backs it). Changes go on the timeline. */
@Injectable()
export class CustomerContactsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(user: AuthUser, customerId: string) {
    await findVisible(this.prisma, user, customerId);
    return this.prisma.base.customerContact.findMany({ where: { customerId }, orderBy: ORDER, ...OMIT });
  }

  /** The first contact becomes the primary. */
  async add(user: AuthUser, customerId: string, input: ContactInput) {
    await findEditable(this.prisma, user, customerId);
    const { isPrimary, ...data } = input;
    return this.prisma.tx(async (tx) => {
      const first = (await tx.customerContact.count({ where: { customerId } })) === 0;
      if (isPrimary && !first) await this.unsetPrimary(tx, customerId);
      const c = await tx.customerContact.create({
        data: { ...data, customerId, isPrimary: first || isPrimary === true },
        ...OMIT,
      });
      await this.event(tx, user, customerId, 'added', c.name);
      return c;
    });
  }

  async update(user: AuthUser, customerId: string, contactId: string, input: ContactUpdate) {
    await findEditable(this.prisma, user, customerId);
    return this.prisma.tx(async (tx) => {
      await this.find(tx, customerId, contactId);
      if (input.isPrimary) await this.unsetPrimary(tx, customerId);
      const c = await tx.customerContact.update({ where: { id: contactId }, data: input, ...OMIT });
      await this.event(tx, user, customerId, 'changed', c.name);
      return c;
    });
  }

  /** Removing the primary promotes the oldest remaining contact. */
  async remove(user: AuthUser, customerId: string, contactId: string) {
    await findEditable(this.prisma, user, customerId);
    await this.prisma.tx(async (tx) => {
      const c = await this.find(tx, customerId, contactId);
      await tx.customerContact.delete({ where: { id: contactId } });
      if (c.isPrimary) {
        const next = await tx.customerContact.findFirst({
          where: { customerId },
          orderBy: { createdAt: 'asc' },
          select: { id: true },
        });
        if (next) await tx.customerContact.update({ where: { id: next.id }, data: { isPrimary: true } });
      }
      await this.event(tx, user, customerId, 'removed', c.name);
    });
  }

  private unsetPrimary(tx: Tx, customerId: string) {
    return tx.customerContact.updateMany({ where: { customerId, isPrimary: true }, data: { isPrimary: false } });
  }

  private async find(tx: Tx, customerId: string, contactId: string) {
    const c = await tx.customerContact.findFirst({
      where: { id: contactId, customerId },
      select: { name: true, isPrimary: true },
    });
    if (!c) throw new AppError(404, ErrorCode.CONTACT_NOT_FOUND, 'Contact not found');
    return c;
  }

  private event(tx: Tx, user: AuthUser, customerId: string, action: 'added' | 'changed' | 'removed', name: string) {
    return tx.customerEvent.create({
      data: { customerId, actorId: user.id, kind: 'UPDATED', meta: { contact: { action, name } } },
    });
  }
}
```

- [ ] **Step 2: `src/customers/customer-contacts.controller.ts`.**

```ts
import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { ApiCookieAuth } from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth-user.js';
import { RequirePermission } from '../rbac/permission.policy.js';
import { idParam } from './customer.schemas.js';
import { contactSchema, contactUpdateSchema, CustomerContactsService } from './customer-contacts.service.js';
import type { ContactInput, ContactUpdate } from './customer-contacts.service.js';

@ApiCookieAuth()
@Controller('customers/:id/contacts')
export class CustomerContactsController {
  constructor(private readonly contacts: CustomerContactsService) {}

  @Get()
  @RequirePermission('customer.read')
  list(@Param('id', { schema: idParam }) id: string, @CurrentUser() user: AuthUser) {
    return this.contacts.list(user, id);
  }

  @Post()
  @RequirePermission('customer.update')
  add(
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: contactSchema }) body: ContactInput,
    @CurrentUser() user: AuthUser,
  ) {
    return this.contacts.add(user, id, body);
  }

  @Patch(':contactId')
  @RequirePermission('customer.update')
  update(
    @Param('id', { schema: idParam }) id: string,
    @Param('contactId', { schema: idParam }) contactId: string,
    @Body({ schema: contactUpdateSchema }) body: ContactUpdate,
    @CurrentUser() user: AuthUser,
  ) {
    return this.contacts.update(user, id, contactId, body);
  }

  @Delete(':contactId')
  @RequirePermission('customer.update')
  remove(
    @Param('id', { schema: idParam }) id: string,
    @Param('contactId', { schema: idParam }) contactId: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.contacts.remove(user, id, contactId);
  }
}
```

- [ ] **Step 3: `src/customers/customer-timeline.service.ts`.**

```ts
import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth-user.js';
import { Page } from '../common/api-response.js';
import { AppError, ErrorCode } from '../common/errors.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { findEditable, findVisible } from './customer-access.js';

const NOTE_KINDS = ['NOTE', 'CALL', 'MEETING', 'VISIT'] as const;
const bigintId = z.string().regex(/^\d{1,18}$/);

export const noteSchema = z.object({
  kind: z.enum(NOTE_KINDS),
  body: z.string().trim().min(1).max(5000),
  /** Backdating is fine; the future is not (a minute of clock skew is). */
  at: z.coerce
    .date()
    .refine((d) => d.getTime() <= Date.now() + 60_000, 'Can not be in the future')
    .optional(),
});
export const noteUpdateSchema = noteSchema.partial();
export const eventsQuerySchema = z.object({
  cursor: bigintId.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});
export const eventIdParam = bigintId;
export type NoteInput = z.infer<typeof noteSchema>;
export type NoteUpdate = z.infer<typeof noteUpdateSchema>;
export type EventsQuery = z.infer<typeof eventsQuerySchema>;

const select = {
  id: true,
  at: true,
  kind: true,
  body: true,
  meta: true,
  actor: { select: { id: true, name: true } },
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.CustomerEventSelect;
type EventRow = Prisma.CustomerEventGetPayload<{ select: typeof select }>;
/** Event ids are bigints: strings in JSON. */
const view = (e: EventRow) => ({ ...e, id: e.id.toString() });

@Injectable()
export class CustomerTimelineService {
  constructor(private readonly prisma: PrismaService) {}

  /** Newest first, keyset on id. */
  async list(user: AuthUser, customerId: string, q: EventsQuery) {
    await findVisible(this.prisma, user, customerId);
    const rows = await this.prisma.base.customerEvent.findMany({
      where: { customerId, ...(q.cursor && { id: { lt: BigInt(q.cursor) } }) },
      orderBy: { id: 'desc' },
      take: q.limit + 1,
      select,
    });
    const page = rows.slice(0, q.limit);
    return new Page(page.map(view), rows.length > q.limit ? page.at(-1)!.id.toString() : null);
  }

  /** A note, call, meeting or visit. Counts as activity on the customer. */
  async add(user: AuthUser, customerId: string, input: NoteInput) {
    await findEditable(this.prisma, user, customerId);
    return this.prisma.tx(async (tx) => {
      const e = await tx.customerEvent.create({ data: { customerId, actorId: user.id, ...input }, select });
      await tx.customer.update({ where: { id: customerId }, data: { lastActivityAt: new Date() } });
      return view(e);
    });
  }

  async edit(user: AuthUser, customerId: string, eventId: string, input: NoteUpdate) {
    await this.findOwnNote(user, customerId, eventId);
    return view(await this.prisma.base.customerEvent.update({ where: { id: BigInt(eventId) }, data: input, select }));
  }

  async remove(user: AuthUser, customerId: string, eventId: string) {
    await this.findOwnNote(user, customerId, eventId);
    await this.prisma.base.customerEvent.delete({ where: { id: BigInt(eventId) } });
  }

  /** Notes are their author's: others get 403. System events are not notes: 404. */
  private async findOwnNote(user: AuthUser, customerId: string, eventId: string) {
    await findEditable(this.prisma, user, customerId);
    const e = await this.prisma.base.customerEvent.findFirst({
      where: { id: BigInt(eventId), customerId, kind: { in: [...NOTE_KINDS] } },
      select: { actorId: true },
    });
    if (!e) throw new AppError(404, ErrorCode.NOTE_NOT_FOUND, 'Note not found');
    if (e.actorId !== user.id) throw new AppError(403, ErrorCode.FORBIDDEN, 'Only the author can change a note');
  }
}
```

- [ ] **Step 4: `src/customers/customer-timeline.controller.ts`.**

```ts
import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { ApiCookieAuth } from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth-user.js';
import { RequirePermission } from '../rbac/permission.policy.js';
import { idParam } from './customer.schemas.js';
import {
  CustomerTimelineService,
  eventIdParam,
  eventsQuerySchema,
  noteSchema,
  noteUpdateSchema,
} from './customer-timeline.service.js';
import type { EventsQuery, NoteInput, NoteUpdate } from './customer-timeline.service.js';

@ApiCookieAuth()
@Controller('customers/:id')
export class CustomerTimelineController {
  constructor(private readonly timeline: CustomerTimelineService) {}

  @Get('events')
  @RequirePermission('customer.read')
  list(
    @Param('id', { schema: idParam }) id: string,
    @Query({ schema: eventsQuerySchema }) q: EventsQuery,
    @CurrentUser() user: AuthUser,
  ) {
    return this.timeline.list(user, id, q);
  }

  @Post('notes')
  @RequirePermission('customer.update')
  add(
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: noteSchema }) body: NoteInput,
    @CurrentUser() user: AuthUser,
  ) {
    return this.timeline.add(user, id, body);
  }

  @Patch('notes/:eventId')
  @RequirePermission('customer.update')
  edit(
    @Param('id', { schema: idParam }) id: string,
    @Param('eventId', { schema: eventIdParam }) eventId: string,
    @Body({ schema: noteUpdateSchema }) body: NoteUpdate,
    @CurrentUser() user: AuthUser,
  ) {
    return this.timeline.edit(user, id, eventId, body);
  }

  @Delete('notes/:eventId')
  @RequirePermission('customer.update')
  remove(
    @Param('id', { schema: idParam }) id: string,
    @Param('eventId', { schema: eventIdParam }) eventId: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.timeline.remove(user, id, eventId);
  }
}
```

In `src/customers/customers.module.ts`, add `CustomerContactsController` and `CustomerTimelineController` at the end of `controllers`, and `CustomerContactsService` and `CustomerTimelineService` to `providers`.

- [ ] **Step 5: e2e.** Add to `test/phase3.e2e-spec.ts`, after the `pool, transfer, Recycle Box, bulk, purge` block:

```ts
  describe('contacts and timeline', () => {
    let c: any;
    beforeAll(async () => {
      c = await create(salesCookie, { name: 'Contacts Co' });
    });
    const contacts = async () => (await as(salesCookie).get(`/customers/${c.id}/contacts`).expect(200)).body.data;
    const add = async (body: object) => (await as(salesCookie).post(`/customers/${c.id}/contacts`, body).expect(201)).body.data;
    const shape = async () => (await contacts()).map((x: any) => [x.name, x.isPrimary]);

    it('the first contact is primary; choosing another moves it; deleting the primary promotes the oldest', async () => {
      const asha = await add({ name: 'Asha', email: 'Asha@Contacts.test' });
      expect(asha).toMatchObject({ isPrimary: true, email: 'asha@contacts.test' });
      const ravi = await add({ name: 'Ravi', phone: '+91 90000 00001' });
      expect(ravi.isPrimary).toBe(false);
      await add({ name: 'Meera', isPrimary: true });
      expect(await shape()).toEqual([['Meera', true], ['Asha', false], ['Ravi', false]]);
      await as(salesCookie).patch(`/customers/${c.id}/contacts/${ravi.id}`, { isPrimary: true, title: 'Buyer' }).expect(200);
      expect((await contacts())[0]).toMatchObject({ name: 'Ravi', title: 'Buyer', isPrimary: true });
      await as(salesCookie).delete(`/customers/${c.id}/contacts/${ravi.id}`).expect(200);
      expect(await shape()).toEqual([['Asha', true], ['Meera', false]]);

      const row = (await as(salesCookie).get('/customers?q=contacts co').expect(200)).body.data.find((r: any) => r.id === c.id);
      expect(row.primaryContact).toEqual({ name: 'Asha' });
      expect(errorOf(await as(salesCookie).post(`/customers/${c.id}/contacts`, { name: 'Bad', email: 'nope' }).expect(400))).toBe('VALIDATION_ERROR');
      expect(errorOf(await as(salesCookie).patch(`/customers/${c.id}/contacts/${asha.id}`, { isPrimary: false }).expect(400))).toBe('VALIDATION_ERROR');
      expect(errorOf(await as(otherCookie).get(`/customers/${c.id}/contacts`).expect(404))).toBe('CUSTOMER_NOT_FOUND');
      const contactEvents = await prisma.base.customerEvent.findMany({ where: { customerId: c.id, kind: 'UPDATED' }, orderBy: { id: 'asc' } });
      expect(contactEvents[0].meta).toEqual({ contact: { action: 'added', name: 'Asha' } });
      expect(contactEvents.at(-1).meta).toEqual({ contact: { action: 'removed', name: 'Ravi' } });
    });

    it('search finds a customer by a contact name or email', async () => {
      const ids = async (q: string) =>
        (await as(salesCookie).get(`/customers?q=${encodeURIComponent(q)}`).expect(200)).body.data.map((r: any) => r.id);
      expect(await ids('asha@contacts')).toEqual([c.id]);
      expect(await ids('meera')).toContain(c.id);
    });

    it('notes: added with customer.update; only the author edits or deletes; system events are not notes', async () => {
      const before = (await as(salesCookie).get(`/customers/${c.id}`)).body.data.lastActivityAt;
      const note = (await as(salesCookie).post(`/customers/${c.id}/notes`, { kind: 'CALL', body: 'Asked for a quote' }).expect(201)).body.data;
      expect(note).toMatchObject({ id: expect.any(String), kind: 'CALL', body: 'Asked for a quote', actor: { id: salesId } });
      expect((await as(salesCookie).get(`/customers/${c.id}`)).body.data.lastActivityAt > before).toBe(true);
      expect(errorOf(await as(adminCookie).patch(`/customers/${c.id}/notes/${note.id}`, { body: 'x' }).expect(403))).toBe('FORBIDDEN');
      expect((await as(salesCookie).patch(`/customers/${c.id}/notes/${note.id}`, { body: 'Sent the quote' }).expect(200)).body.data.body).toBe('Sent the quote');
      const created = await prisma.base.customerEvent.findFirst({ where: { customerId: c.id, kind: 'CREATED' } });
      expect(errorOf(await as(salesCookie).patch(`/customers/${c.id}/notes/${created.id}`, { body: 'x' }).expect(404))).toBe('NOTE_NOT_FOUND');
      const tomorrow = new Date(Date.now() + 86_400_000).toISOString();
      expect(errorOf(await as(salesCookie).post(`/customers/${c.id}/notes`, { kind: 'NOTE', body: 'x', at: tomorrow }).expect(400))).toBe('VALIDATION_ERROR');
      await as(salesCookie).delete(`/customers/${c.id}/notes/${note.id}`).expect(200);
      expect(await prisma.base.customerEvent.findUnique({ where: { id: BigInt(note.id) } })).toBeNull();
    });

    it('the timeline pages newest first', async () => {
      for (const body of ['one', 'two', 'three'])
        await as(salesCookie).post(`/customers/${c.id}/notes`, { kind: 'NOTE', body }).expect(201);
      const all: any[] = [];
      let cursor: string | null = null;
      do {
        const res = await as(salesCookie).get(`/customers/${c.id}/events?limit=2${cursor ? `&cursor=${cursor}` : ''}`).expect(200);
        all.push(...res.body.data);
        cursor = res.body.meta.nextCursor;
      } while (cursor);
      expect(all.slice(0, 3).map((e) => e.body)).toEqual(['three', 'two', 'one']);
      expect(all.at(-1).kind).toBe('CREATED');
      expect(new Set(all.map((e) => e.id)).size).toBe(all.length);
    });
  });
```

- [ ] **Step 6: Verify and commit.** Run `npx tsc --noEmit && npm run lint && npx vitest run` and the e2e suite. Expected: all pass.

```bash
git add src/customers test/phase3.e2e-spec.ts
git commit -m "feat(server): customer contacts with one primary, timeline with author-only notes"
```

---

### Task 7: CSV import

**Files:**
- Create: `src/customers/customer-csv.ts`, `src/customers/customer-csv.spec.ts`, `src/customers/customer-io.service.ts`, `src/customers/customer-io.controller.ts`
- Modify: `package.json` (`csv-parse`), `src/prisma/prisma.service.ts`, `src/customers/customers.module.ts`, `test/harness.ts`, `test/phase3.e2e-spec.ts`

**Interfaces:**
- Consumes: `customerFields`, `email`, `phone` (Task 3); `defaultTypeId`, `hasPermission`; `AuditService.log()`.
- Produces:
  - from `customer-csv.ts`: `normalizeHeader(h)`, `parseCsv(buffer) → { headers, records }`, `buildImport(records, refs) → { rows, errors }`, types `ImportRefs`, `ImportRow`, `ImportError`.
  - `PrismaService.tx(fn, options?: { timeout?: number })`.
  - `CustomerIoService.import(user, file, dryRun)`; `UploadedCsv`.
  - `POST /customers/import[?dryRun=true]` (multipart field `file`).
  - Harness: `upload(cookie, url, csv, filename?)`.

- [ ] **Step 1: Dependency.** Run `npm install csv-parse`. Expected: `csv-parse` in `dependencies`.

- [ ] **Step 2: Failing unit tests.** Create `src/customers/customer-csv.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { buildImport, parseCsv, type ImportRefs } from './customer-csv.js';

const refs: ImportRefs = {
  lookups: {
    TYPE: new Map([['lead', 't-lead'], ['prospect', 't-prospect']]),
    SOURCE: new Map([['website', 's-web']]),
    GRADE: new Map(),
    BUSINESS_TYPE: new Map(),
  },
  countries: new Map([['in', 'IN'], ['india', 'IN']]),
  users: new Map([['me@x.test', 'u-me'], ['other@x.test', 'u-other']]),
  importerId: 'u-me',
  canAssign: false,
  defaultTypeId: 't-lead',
};
const csv = (s: string) => parseCsv(Buffer.from(s));

describe('parseCsv', () => {
  it('strips a BOM, normalizes headers, keeps quoted commas and line breaks', () => {
    const { headers, records } = csv('\uFEFFName, Contact Person-Email ,Notes\r\n"Acme, Ltd",a@b.test,"line 1\nline 2"\r\n');
    expect(headers).toEqual(['name', 'contact_person_email', 'notes']);
    expect(records).toEqual([{ name: 'Acme, Ltd', contact_person_email: 'a@b.test', notes: 'line 1\nline 2' }]);
  });
});

describe('buildImport', () => {
  it('maps aliases and names to ids, defaults the type, creates the primary contact', () => {
    const { records } = csv(
      'Company,Province,Country,Status,Source,Contact Person Name,Contact Person Email\n' +
        '"Acme, Ltd",Gujarat,india,prospect,Website,Asha,ASHA@acme.test\n' +
        'Beta,,,,,,\n',
    );
    const { rows, errors } = buildImport(records, refs);
    expect(errors).toEqual([]);
    expect(rows[0]).toEqual({
      customer: expect.objectContaining({
        name: 'Acme, Ltd',
        state: 'Gujarat',
        countryCode: 'IN',
        typeId: 't-prospect',
        sourceId: 's-web',
        ownerId: 'u-me',
      }),
      contact: { name: 'Asha', email: 'asha@acme.test', phone: null },
    });
    expect(rows[1]).toEqual({
      customer: expect.objectContaining({ name: 'Beta', typeId: 't-lead', countryCode: null, sourceId: null }),
      contact: null,
    });
  });

  it('name wins over company; company fills an empty name', () => {
    const { rows } = buildImport(csv('name,company\nPerson,Firm\n,Only Firm\n').records, refs);
    expect(rows.map((r) => r.customer.name)).toEqual(['Person', 'Only Firm']);
  });

  it('reports every problem with its spreadsheet row and column, and keeps only clean rows', () => {
    const { records } = csv(
      'name,email,type,country,owner_email,contact_email\n' + 'Ok,,,,,\n' + ',bad,Nope,Atlantis,other@x.test,x@y.test\n',
    );
    const { rows, errors } = buildImport(records, refs);
    expect(rows).toHaveLength(1);
    expect(errors.map((e) => `${e.row}:${e.field}`)).toEqual([
      '3:name',
      '3:email',
      '3:type',
      '3:country',
      '3:owner_email',
      '3:contact_name',
    ]);
  });

  it("owner_email may name someone else with customer.transfer_pool; the export's injection guard is undone", () => {
    const { rows, errors } = buildImport(csv("name,owner_email\n'=SUM(1),other@x.test\n").records, { ...refs, canAssign: true });
    expect(errors).toEqual([]);
    expect(rows[0]!.customer).toMatchObject({ name: '=SUM(1)', ownerId: 'u-other' });
  });
});
```

Run `npx vitest run src/customers/customer-csv.spec.ts`. Expected: FAIL (module not found).

- [ ] **Step 3: `src/customers/customer-csv.ts`.**

```ts
import { parse } from 'csv-parse/sync';
import { z } from 'zod';
import type { Prisma } from '../generated/prisma/client.js';
import type { LookupList } from '../generated/prisma/enums.js';
import { customerFields, email, phone } from './customer.schemas.js';

type ListName = Exclude<LookupList, 'COUNTRY'>;

/** "Contact Person-Email " → "contact_person_email". */
export const normalizeHeader = (h: string) => h.trim().toLowerCase().replace(/[\s-]+/g, '_');

/** Headers (normalized) and records. The whole file: uploads are capped at 10 MB. */
export function parseCsv(input: Buffer): { headers: string[]; records: Record<string, string>[] } {
  let headers: string[] = [];
  const records = parse(input, {
    bom: true,
    columns: (h: string[]) => (headers = h.map(normalizeHeader)),
    skip_empty_lines: true,
    trim: true,
    relax_column_count: true,
  }) as Record<string, string>[];
  return { headers, records };
}

/** Canonical column → aliases (normalized). The first non-empty one wins, so `name` beats `company`. */
const COLUMNS = {
  name: ['company'],
  email: [],
  phone: [],
  fax: [],
  website: [],
  address: [],
  city: [],
  state: ['province'],
  postal_code: [],
  bank_name: [],
  bank_account: [],
  notes: [],
  country: [],
  type: ['status'],
  source: [],
  grade: [],
  business_type: [],
  contact_name: ['contact_person_name'],
  contact_email: ['contact_person_email'],
  contact_phone: ['contact_person_phone'],
  owner_email: [],
} satisfies Record<string, string[]>;
type Column = keyof typeof COLUMNS;

const TEXT = ['name', 'email', 'phone', 'fax', 'website', 'address', 'city', 'state', 'postal_code', 'bank_name', 'bank_account', 'notes'] as const;
const LISTS = { type: 'TYPE', source: 'SOURCE', grade: 'GRADE', business_type: 'BUSINESS_TYPE' } as const satisfies Partial<Record<Column, ListName>>;

const camel = (s: string) => s.replace(/_(\w)/g, (_, c: string) => c.toUpperCase());
const snake = (s: string) => s.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);

const rowSchema = z.object(customerFields).pick({
  name: true,
  email: true,
  phone: true,
  fax: true,
  website: true,
  address: true,
  city: true,
  state: true,
  postalCode: true,
  bankName: true,
  bankAccount: true,
  notes: true,
});
const contactSchema = z.object({ name: z.string().max(200), email, phone });

export interface ImportRefs {
  /** Active values per list: lower-cased name → id. */
  lookups: Record<ListName, Map<string, string>>;
  /** Lower-cased ISO code and English name → ISO code. */
  countries: Map<string, string>;
  /** ACTIVE users: email → id. */
  users: Map<string, string>;
  importerId: string;
  /** customer.transfer_pool: owner_email may name someone else. */
  canAssign: boolean;
  defaultTypeId: string | null;
}
export interface ImportRow {
  customer: Omit<Prisma.CustomerCreateManyInput, 'createdById'>;
  contact: z.infer<typeof contactSchema> | null;
}
export interface ImportError {
  /** The spreadsheet row: the header is row 1. */
  row: number;
  /** The canonical CSV column. */
  field: string;
  message: string;
}

/** Undoes the export's CSV-injection guard: a ' in front of = + - @ tab or CR. */
const unguard = (s: string) => (/^'[=+\-@\t\r]/.test(s) ? s.slice(1) : s);

/** Validates every record and maps names to ids. Pure: the caller loads `refs` once. */
export function buildImport(records: Record<string, string | undefined>[], refs: ImportRefs) {
  const rows: ImportRow[] = [];
  const errors: ImportError[] = [];
  records.forEach((record, i) => {
    const row = i + 2;
    const failedBefore = errors.length;
    const fail = (field: string, message: string) => errors.push({ row, field, message });
    const cell = (col: Column) => {
      for (const h of [col, ...COLUMNS[col]]) {
        const v = record[h]?.trim();
        if (v) return unguard(v);
      }
      return '';
    };

    const fields = rowSchema.safeParse(Object.fromEntries(TEXT.map((c) => [camel(c), cell(c)])));
    if (!fields.success) for (const issue of fields.error.issues) fail(snake(String(issue.path[0])), issue.message);

    const ids: Partial<Record<keyof typeof LISTS, string>> = {};
    for (const [col, list] of Object.entries(LISTS) as [keyof typeof LISTS, ListName][]) {
      const v = cell(col);
      if (!v) continue;
      const id = refs.lookups[list].get(v.toLowerCase());
      if (id) ids[col] = id;
      else fail(col, `"${v}" is not an active value of the ${list} list`);
    }

    const countryCell = cell('country');
    const countryCode = countryCell ? (refs.countries.get(countryCell.toLowerCase()) ?? null) : null;
    if (countryCell && !countryCode) fail('country', `Unknown country "${countryCell}"`);

    let ownerId = refs.importerId;
    const ownerEmail = cell('owner_email').toLowerCase();
    if (ownerEmail) {
      const id = refs.users.get(ownerEmail);
      if (!id) fail('owner_email', 'Not an active user');
      else if (id !== refs.importerId && !refs.canAssign) fail('owner_email', 'Choosing another owner needs customer.transfer_pool');
      else ownerId = id;
    }

    const c = { name: cell('contact_name'), email: cell('contact_email'), phone: cell('contact_phone') };
    const contact = contactSchema.safeParse(c);
    if (!contact.success) for (const issue of contact.error.issues) fail(`contact_${String(issue.path[0])}`, issue.message);
    if (!c.name && (c.email || c.phone)) fail('contact_name', 'Required when a contact email or phone is set');

    if (errors.length > failedBefore || !fields.success || !contact.success) return;
    rows.push({
      customer: {
        ...fields.data,
        typeId: ids.type ?? refs.defaultTypeId,
        sourceId: ids.source ?? null,
        gradeId: ids.grade ?? null,
        businessTypeId: ids.business_type ?? null,
        countryCode,
        ownerId,
      },
      contact: c.name ? contact.data : null,
    });
  });
  return { rows, errors };
}
```

Run `npx vitest run src/customers/customer-csv.spec.ts`. Expected: PASS.

- [ ] **Step 4: Long transactions.** In `src/prisma/prisma.service.ts`, replace `tx()` with:

```ts
  /** Interactive transaction with the audit settings applied first. Pass `timeout` for long ones (imports). */
  tx<T>(fn: (tx: Tx) => Promise<T>, options?: { timeout?: number }): Promise<T> {
    return this.base.$transaction(async (tx) => {
      await tx.$queryRaw(auditSettings(this.actorId()));
      return fn(tx);
    }, options);
  }
```

- [ ] **Step 5: `src/customers/customer-io.service.ts`.**

```ts
import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth-user.js';
import { AppError, ErrorCode } from '../common/errors.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { hasPermission } from '../rbac/permission.policy.js';
import { defaultTypeId } from './customer-access.js';
import { buildImport, parseCsv, type ImportRefs } from './customer-csv.js';

const MAX_ROWS = 50_000;
const BATCH = 1_000;
const MAX_ERRORS = 500;

/** What multer's memory storage hands over (@types/multer is not installed). */
export interface UploadedCsv {
  buffer: Buffer;
  originalname: string;
  size: number;
  mimetype: string;
}

@Injectable()
export class CustomerIoService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** All or nothing: one transaction, batches of 1,000. A dry run validates and writes nothing. */
  async import(user: AuthUser, file: UploadedCsv | undefined, dryRun: boolean) {
    if (!file) throw new AppError(400, ErrorCode.BAD_REQUEST, 'Attach the CSV file as the "file" field');
    let parsed: ReturnType<typeof parseCsv>;
    try {
      parsed = parseCsv(file.buffer);
    } catch (err) {
      throw new AppError(400, ErrorCode.IMPORT_INVALID, `Not a readable CSV file: ${(err as Error).message}`);
    }
    const { headers, records } = parsed;
    if (!headers.includes('name') && !headers.includes('company'))
      throw new AppError(400, ErrorCode.IMPORT_INVALID, 'The file needs a "name" column', [
        { field: 'name', message: 'Missing column' },
      ]);
    if (!records.length) throw new AppError(400, ErrorCode.IMPORT_INVALID, 'The file has no rows');
    if (records.length > MAX_ROWS)
      throw new AppError(400, ErrorCode.IMPORT_INVALID, `At most ${MAX_ROWS.toLocaleString('en')} rows per file`);

    const { rows, errors } = buildImport(records, await this.refs(user));
    if (dryRun) return { rows: records.length, valid: rows.length, errors: errors.slice(0, MAX_ERRORS) };
    if (errors.length)
      throw new AppError(
        400,
        ErrorCode.IMPORT_INVALID,
        `${records.length - rows.length} rows have errors; nothing was imported`,
        errors.slice(0, MAX_ERRORS),
      );

    await this.prisma.tx(
      async (tx) => {
        for (let i = 0; i < rows.length; i += BATCH) {
          const batch = rows.slice(i, i + BATCH);
          // INSERT … RETURNING gives the rows back in file order, and the codes follow it.
          const created = await tx.customer.createManyAndReturn({
            data: batch.map((r) => ({ ...r.customer, createdById: user.id })),
            select: { id: true },
          });
          const contacts = batch.flatMap((r, j) =>
            r.contact ? [{ ...r.contact, customerId: created[j]!.id, isPrimary: true }] : [],
          );
          if (contacts.length) await tx.customerContact.createMany({ data: contacts });
          await tx.customerEvent.createMany({
            data: created.map((c) => ({
              customerId: c.id,
              actorId: user.id,
              kind: 'IMPORTED' as const,
              meta: { fileName: file.originalname },
            })),
          });
        }
      },
      { timeout: 300_000 },
    );
    await this.audit.log({
      action: 'customer.imported',
      entity: 'customers',
      meta: { rows: rows.length, fileName: file.originalname },
    });
    return { imported: rows.length };
  }

  /** Dropdown names, countries and users, loaded once per file. */
  private async refs(user: AuthUser): Promise<ImportRefs> {
    const [values, users, typeId] = await Promise.all([
      this.prisma.base.lookupValue.findMany({
        where: { isActive: true },
        select: { id: true, list: true, name: true, code: true },
      }),
      this.prisma.base.user.findMany({ where: { status: 'ACTIVE' }, select: { id: true, email: true } }),
      defaultTypeId(this.prisma),
    ]);
    const lookups: ImportRefs['lookups'] = { TYPE: new Map(), SOURCE: new Map(), GRADE: new Map(), BUSINESS_TYPE: new Map() };
    const countries = new Map<string, string>();
    for (const v of values) {
      if (v.list !== 'COUNTRY') lookups[v.list].set(v.name.toLowerCase(), v.id);
      else if (v.code) countries.set(v.code.toLowerCase(), v.code).set(v.name.toLowerCase(), v.code);
    }
    return {
      lookups,
      countries,
      users: new Map(users.map((u) => [u.email, u.id])),
      importerId: user.id,
      canAssign: hasPermission(user, 'customer.transfer_pool'),
      defaultTypeId: typeId,
    };
  }
}
```

- [ ] **Step 6: `src/customers/customer-io.controller.ts`.**

```ts
import { Controller, HttpCode, Post, Query, UploadedFile, UseInterceptors } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiCookieAuth } from '@nestjs/swagger';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth-user.js';
import { RequirePermission } from '../rbac/permission.policy.js';
import { CustomerIoService } from './customer-io.service.js';
import type { UploadedCsv } from './customer-io.service.js';

const importQuerySchema = z.object({ dryRun: z.stringbool().default(false) });

/** Registered before CustomersController (customers.module.ts), so /customers/export is not read as an id. */
@ApiCookieAuth()
@Controller('customers')
export class CustomerIoController {
  constructor(private readonly io: CustomerIoService) {}

  /** Guards run before the interceptor: a caller without customer.import never uploads. Over 10 MB: 413. */
  @Post('import')
  @HttpCode(200)
  @RequirePermission('customer.import')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 10 * 1024 * 1024, files: 1 } }))
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: { type: 'object', required: ['file'], properties: { file: { type: 'string', format: 'binary' } } },
  })
  import(
    @UploadedFile() file: UploadedCsv | undefined,
    @Query({ schema: importQuerySchema }) q: z.infer<typeof importQuerySchema>,
    @CurrentUser() user: AuthUser,
  ) {
    return this.io.import(user, file, q.dryRun);
  }
}
```

In `src/customers/customers.module.ts`, add `CustomerIoController` to `controllers` **before** `CustomerActionsController` and `CustomersController`, and `CustomerIoService` to `providers`. The module now reads:

```ts
@Module({
  imports: [AuditModule],
  // Express matches in registration order: fixed paths (/customers/export, /customers/bulk)
  // before CustomersController's GET /customers/:id.
  controllers: [
    CustomerCodeController,
    CustomerIoController,
    CustomerActionsController,
    CustomersController,
    CustomerContactsController,
    CustomerTimelineController,
  ],
  providers: [
    CustomerCodeService,
    CustomersService,
    CustomerStateService,
    CustomerPurgeJob,
    CustomerContactsService,
    CustomerTimelineService,
    CustomerIoService,
  ],
})
export class CustomersModule {}
```

- [ ] **Step 7: Harness `upload`.** In `test/harness.ts`, add after `anon`:

```ts
/** A multipart upload of `csv` as the "file" field. */
export const upload = (cookie: string, url: string, csv: string | Buffer, filename = 'customers.csv') =>
  request(app.getHttpServer())
    .post(url)
    .set('Cookie', cookie)
    .set('Origin', WEB)
    .attach('file', Buffer.from(csv), filename);
```

Add `upload` to the harness import in `test/phase3.e2e-spec.ts`.

- [ ] **Step 8: e2e.** Add to `test/phase3.e2e-spec.ts`, after the `contacts and timeline` block:

```ts
  describe('CSV import', () => {
    const count = async (q: string) =>
      (await as(adminCookie).get(`/customers/count?q=${encodeURIComponent(q)}`)).body.data.count;

    it('a dry run reports every bad row; the real import of that file writes nothing', async () => {
      const csv = 'name,email,type\nImpbad Ok,ok@imp.test,\nImpbad Email,not-an-email,\nImpbad Type,,Nonexistent\n,nobody@imp.test,\n';
      const dry = (await upload(adminCookie, '/customers/import?dryRun=true', csv).expect(200)).body.data;
      expect(dry).toMatchObject({ rows: 4, valid: 1 });
      expect(dry.errors.map((e: any) => [e.row, e.field])).toEqual([[3, 'email'], [4, 'type'], [5, 'name']]);
      const res = await upload(adminCookie, '/customers/import', csv).expect(400);
      expect(errorOf(res)).toBe('IMPORT_INVALID');
      expect(res.body.details).toContainEqual(expect.objectContaining({ row: 3, field: 'email' }));
      expect(await count('impbad')).toBe(0);
    });

    it('imports with codes in file order, contacts, owners, IMPORTED events and one event-log entry', async () => {
      const { nextNumber } = (await as(adminCookie).get('/settings/customer-code')).body.data;
      const csv = [
        'Name,Email,Phone,Province,Country,Type,Source,Contact Name,Contact Email,Owner Email',
        'Imp Alpha,alpha@imp.test,+91 11111 11111,Gujarat,India,Prospect,Website,Asha,asha@imp.test,',
        '"Imp Beta, Ltd",,,,IN,,,,,other@topcity.test',
        'Imp Gamma,,,,,,,,,',
      ].join('\r\n');
      expect((await upload(adminCookie, '/customers/import', csv, 'leads.csv').expect(200)).body.data).toEqual({ imported: 3 });
      const rows = await prisma.base.customer.findMany({
        where: { name: { startsWith: 'Imp ' } },
        orderBy: { codeNumber: 'asc' },
        include: { type: true, source: true, contacts: true },
      });
      expect(rows.map((r: any) => r.name)).toEqual(['Imp Alpha', 'Imp Beta, Ltd', 'Imp Gamma']);
      // nextNumber is past 100,000 by now (Task 3), so no padding.
      expect(rows.map((r: any) => r.code)).toEqual([0, 1, 2].map((i) => `CUST-${nextNumber + i}`));
      expect(rows[0]).toMatchObject({
        state: 'Gujarat',
        countryCode: 'IN',
        phone: '+91 11111 11111',
        type: { name: 'Prospect' },
        source: { name: 'Website' },
        ownerId: adminId,
      });
      expect(rows[0].contacts).toMatchObject([{ name: 'Asha', email: 'asha@imp.test', isPrimary: true }]);
      expect(rows[1]).toMatchObject({ countryCode: 'IN', ownerId: otherId });
      expect(rows[2]).toMatchObject({ type: { name: 'Lead' }, contacts: [] });
      const ids = rows.map((r: any) => r.id);
      expect(await prisma.base.customerEvent.count({ where: { customerId: { in: ids }, kind: 'IMPORTED' } })).toBe(3);
      expect(await lastAudit({ action: 'customer.imported' })).toMatchObject({ actorId: adminId, meta: { rows: 3, fileName: 'leads.csv' } });
    });

    it("imports the old CRM's sample format", async () => {
      const csv = [
        'name,email,phone,company,address,city,province,country,postal_code,fax,bank_name,bank_account,website,contact_person_name,contact_person_email,contact_person_phone,notes,status',
        'Old Lumen Traders,lumen@old.test,+91 22222 22222,Lumen Pvt Ltd,12 MG Road,Surat,Gujarat,India,395007,,HDFC,001122334455,www.lumen.test,Ravi Patel,ravi@lumen.test,+91 33333 33333,From the old CRM,Lead',
        ',,,Old Only Company,,,,,,,,,,,,,,Customer',
      ].join('\n');
      expect((await upload(adminCookie, '/customers/import', csv).expect(200)).body.data).toEqual({ imported: 2 });
      const lumen = await prisma.base.customer.findFirst({ where: { name: 'Old Lumen Traders' }, include: { type: true, contacts: true } });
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
      expect(lumen.contacts).toMatchObject([{ name: 'Ravi Patel', phone: '+91 33333 33333', isPrimary: true }]);
      expect(await prisma.base.customer.findFirst({ where: { name: 'Old Only Company' }, include: { type: true } })).toMatchObject({
        type: { name: 'Customer' },
      });
    });

    it('needs a file with a name column, customer.import, and at most 10 MB', async () => {
      expect(errorOf(await as(adminCookie).post('/customers/import').expect(400))).toBe('BAD_REQUEST');
      expect(errorOf(await upload(adminCookie, '/customers/import', 'email\na@b.test\n').expect(400))).toBe('IMPORT_INVALID');
      expect(errorOf(await upload(salesCookie, '/customers/import', 'name\nX\n').expect(403))).toBe('FORBIDDEN');
      const big = `name\n${'x'.repeat(10 * 1024 * 1024)}\n`;
      expect(errorOf(await upload(adminCookie, '/customers/import', big).expect(413))).toBe('PAYLOAD_TOO_LARGE');
    });
  });
```

- [ ] **Step 9: Verify and commit.** Run `npx tsc --noEmit && npm run lint && npx vitest run` and the e2e suite. Expected: all pass.

```bash
git add package.json package-lock.json src test
git commit -m "feat(server): customer CSV import - dry run, all-or-nothing, aliases for the old CRM format, row-level errors"
```

---

### Task 8: CSV export

**Files:**
- Modify: `src/customers/customer-csv.ts`, `src/customers/customer-csv.spec.ts`, `src/customers/customer-io.service.ts`, `src/customers/customer-io.controller.ts`, `test/phase3.e2e-spec.ts`

**Interfaces:**
- Consumes: `customerWhere()`, `customerFilterSchema` (Task 3); `RawResponse`.
- Produces:
  - `csvCell(v)`, `csvLine(cells)`, `EXPORT_HEADER`
  - `CustomerIoService.export(user, filter): Promise<StreamableFile>`
  - `GET /customers/export?<list filters>`: `text/csv`, outside the envelope.

- [ ] **Step 1: Failing unit test.** Append to `src/customers/customer-csv.spec.ts` (and add `csvCell, csvLine, EXPORT_HEADER` to its import):

```ts
describe('csvCell', () => {
  it('guards formulas (CSV injection) and quotes per RFC 4180', () => {
    expect(csvCell('=1+1')).toBe("'=1+1");
    expect(csvCell('+91 98765')).toBe("'+91 98765");
    expect(csvCell('@cmd')).toBe("'@cmd");
    expect(csvCell('a,"b"')).toBe('"a,""b"""');
    expect(csvCell('line\nbreak')).toBe('"line\nbreak"');
    expect(csvCell(null)).toBe('');
    expect(csvLine(['a', null, 'b'])).toBe('a,,b\r\n');
  });

  it('an exported file re-imports to the same values', () => {
    const line = csvLine(['CUST-0001', "=HYPERLINK(\"x\")", '+91 1', 'a, b']);
    const { records } = parseCsv(Buffer.from(csvLine(['code', 'name', 'phone', 'notes']) + line));
    expect(records[0]).toEqual({ code: 'CUST-0001', name: "'=HYPERLINK(\"x\")", phone: "'+91 1", notes: 'a, b' });
    expect(buildImport(records, refs).rows[0]!.customer).toMatchObject({ name: '=HYPERLINK("x")', phone: '+91 1', notes: 'a, b' });
  });

  it('the export header is the import columns plus code, owner and creation time', () => {
    expect(EXPORT_HEADER[0]).toBe('code');
    expect(EXPORT_HEADER).toContain('owner_email');
    expect(EXPORT_HEADER.at(-1)).toBe('created_at');
  });
});
```

Run `npx vitest run src/customers/customer-csv.spec.ts`. Expected: FAIL (`csvCell` not exported).

- [ ] **Step 2: Export helpers.** Append to `src/customers/customer-csv.ts`:

```ts
/** The import columns, plus code, owner_email and created_at; a re-import ignores the extras. */
export const EXPORT_HEADER = [
  'code',
  'name',
  'email',
  'phone',
  'fax',
  'website',
  'address',
  'city',
  'state',
  'postal_code',
  'country',
  'type',
  'source',
  'grade',
  'business_type',
  'bank_name',
  'bank_account',
  'notes',
  'contact_name',
  'contact_email',
  'contact_phone',
  'owner_email',
  'created_at',
] as const;

/** One cell: text a spreadsheet would run as a formula gets a leading ' (CSV injection), then RFC 4180 quoting. */
export function csvCell(v: string | null | undefined): string {
  let s = v ?? '';
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export const csvLine = (cells: readonly (string | null | undefined)[]) => `${cells.map(csvCell).join(',')}\r\n`;
```

Run `npx vitest run src/customers/customer-csv.spec.ts`. Expected: PASS.

- [ ] **Step 3: Service.** In `src/customers/customer-io.service.ts`:

- change the first import to `import { Injectable, StreamableFile } from '@nestjs/common';`;
- add `import { Readable } from 'node:stream';` and `import type { Prisma } from '../generated/prisma/client.js';`;
- import `customerWhere` beside `defaultTypeId` from `./customer-access.js`;
- import `csvLine` and `EXPORT_HEADER` beside `buildImport` from `./customer-csv.js`;
- add `import type { CustomerFilter } from './customer.schemas.js';`.

Add above the class:

```ts
const exportSelect = {
  codeNumber: true,
  code: true,
  name: true,
  email: true,
  phone: true,
  fax: true,
  website: true,
  address: true,
  city: true,
  state: true,
  postalCode: true,
  countryCode: true,
  bankName: true,
  bankAccount: true,
  notes: true,
  createdAt: true,
  type: { select: { name: true } },
  source: { select: { name: true } },
  grade: { select: { name: true } },
  businessType: { select: { name: true } },
  contacts: { where: { isPrimary: true }, select: { name: true, email: true, phone: true }, take: 1 },
  owner: { select: { email: true } },
} satisfies Prisma.CustomerSelect;
type ExportRow = Prisma.CustomerGetPayload<{ select: typeof exportSelect }>;

/** In EXPORT_HEADER order. */
const exportLine = (c: ExportRow) =>
  csvLine([
    c.code,
    c.name,
    c.email,
    c.phone,
    c.fax,
    c.website,
    c.address,
    c.city,
    c.state,
    c.postalCode,
    c.countryCode,
    c.type?.name,
    c.source?.name,
    c.grade?.name,
    c.businessType?.name,
    c.bankName,
    c.bankAccount,
    c.notes,
    c.contacts[0]?.name,
    c.contacts[0]?.email,
    c.contacts[0]?.phone,
    c.owner?.email,
    c.createdAt.toISOString(),
  ]);
```

Add to the class:

```ts
  /** The list's filters and data scope. Streamed: memory stays flat at any size. Logged with the row count. */
  async export(user: AuthUser, f: CustomerFilter) {
    const where = customerWhere(user, f);
    const rows = await this.prisma.base.customer.count({ where });
    await this.audit.log({
      action: 'customer.exported',
      entity: 'customers',
      meta: { filters: JSON.parse(JSON.stringify(f)) as Prisma.InputJsonObject, rows },
    });
    const day = new Date().toISOString().slice(0, 10);
    return new StreamableFile(Readable.from(this.lines(where)), {
      type: 'text/csv; charset=utf-8',
      disposition: `attachment; filename="customers-${day}.csv"`,
    });
  }

  /** A BOM (Excel reads UTF-8 then), the header, then keyset batches of 1,000 on code_number. */
  private async *lines(where: Prisma.CustomerWhereInput) {
    yield `\uFEFF${csvLine(EXPORT_HEADER)}`;
    let after: bigint | null = null;
    for (;;) {
      const batch = await this.prisma.base.customer.findMany({
        where: after === null ? where : { AND: [where, { codeNumber: { lt: after } }] },
        orderBy: { codeNumber: 'desc' },
        take: BATCH,
        select: exportSelect,
      });
      if (batch.length) yield batch.map(exportLine).join('');
      if (batch.length < BATCH) return;
      after = batch.at(-1)!.codeNumber;
    }
  }
```

- [ ] **Step 4: Route.** In `src/customers/customer-io.controller.ts`:

- add `Get` to the `@nestjs/common` import;
- add `import { RawResponse } from '../common/api-response.js';` and `import { customerFilterSchema } from './customer.schemas.js';`;
- add `import type { CustomerFilter } from './customer.schemas.js';`.

Add as the first handler of the class:

```ts
  /** A CSV download, outside the JSON envelope. Errors before the first byte still get the error envelope. */
  @Get('export')
  @RawResponse()
  @RequirePermission('customer.export')
  export(@Query({ schema: customerFilterSchema }) f: CustomerFilter, @CurrentUser() user: AuthUser) {
    return this.io.export(user, f);
  }
```

- [ ] **Step 5: e2e.** Add to `test/phase3.e2e-spec.ts`, after the `CSV import` block:

```ts
  describe('CSV export', () => {
    it('streams CSV in scope with the injection guard, is logged, and re-imports to the same values', async () => {
      await create(adminCookie, { name: '=SUM(1+1) Zexport', phone: '+1 555 0100' });
      await create(adminCookie, { name: 'Zexport Plain, Inc', notes: 'line one\nline two' });
      const res = await as(adminCookie).get('/customers/export?q=zexport').expect(200);
      expect(res.headers['content-type']).toMatch(/^text\/csv/);
      expect(res.headers['content-disposition']).toMatch(/^attachment; filename="customers-\d{4}-\d{2}-\d{2}\.csv"$/);
      expect(res.text.startsWith('\uFEFFcode,name,email,')).toBe(true);
      expect(res.text).toContain(",'=SUM(1+1) Zexport,");
      expect(res.text).toContain(",'+1 555 0100,");
      expect(res.text).toContain(',"Zexport Plain, Inc",');
      expect(res.text).toContain('"line one\nline two"');
      expect(await lastAudit({ action: 'customer.exported' })).toMatchObject({
        actorId: adminId,
        meta: { rows: 2, filters: { q: 'zexport' } },
      });

      expect((await upload(adminCookie, '/customers/import', res.text).expect(200)).body.data).toEqual({ imported: 2 });
      const names = (await prisma.base.customer.findMany({ where: { name: { contains: 'Zexport' } } })).map((c: any) => c.name);
      expect(names.filter((n: string) => n === '=SUM(1+1) Zexport')).toHaveLength(2);
      expect(names.filter((n: string) => n === 'Zexport Plain, Inc')).toHaveLength(2);
    });

    it('needs customer.export; a manager exports only their own scope', async () => {
      expect(errorOf(await as(salesCookie).get('/customers/export').expect(403))).toBe('FORBIDDEN');
      const manager = await login('manager@topcity.test', 'user-password');
      // The manager has no department, so their scope falls back to their own customers: none left.
      expect((await as(manager).get('/customers/export').expect(200)).text.trim().split('\r\n')).toHaveLength(1);
    });
  });
```

- [ ] **Step 6: Verify and commit.** Run `npx tsc --noEmit && npm run lint && npx vitest run` and the e2e suite. Expected: all pass.

```bash
git add src/customers test/phase3.e2e-spec.ts
git commit -m "feat(server): customer CSV export - streamed in keyset batches, injection guard, logged, re-importable"
```

---

### Task 9: Scale check, app database, docs, final verification

**Files:**
- Create: `scripts/perf-customers.mjs`
- Modify: `docs/TASKS.md`

- [ ] **Step 1: `scripts/perf-customers.mjs`.** A by-hand check, not part of CI:

```js
// Fills the TEST database with synthetic customers and prints the query plans the API relies on.
// By hand only, after an e2e run (it needs the schema and the test users):
//   node scripts/perf-customers.mjs [customers=200000]
// A Supabase free tier (500 MB) fits about 200k; use 1000000 where the database has room.
// The next e2e run resets the database.
import 'dotenv/config';
import pg from 'pg';

const url = process.env.TEST_DATABASE_URL;
const identity = (u) => (u ? `${new URL(u).hostname}${new URL(u).pathname}` : undefined);
if (!url) throw new Error('TEST_DATABASE_URL is not set');
if ([process.env.DATABASE_URL, process.env.DIRECT_URL].map(identity).includes(identity(url)))
  throw new Error('TEST_DATABASE_URL names the app database: refusing to fill it');

const N = Number(process.argv[2] ?? 200_000);
const db = new pg.Client({ connectionString: url });
await db.connect();
const q = (sql, params) => db.query(sql, params);

const owner = (await q(`SELECT id FROM users WHERE email = 'sales@topcity.test'`)).rows[0]?.id;
if (!owner) throw new Error('Run the e2e suite first: it creates the schema and sales@topcity.test');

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
  await q('ANALYZE customers');
  await q('ANALYZE customer_contacts');

  const plans = {
    'newest, scope ALL': `SELECT id FROM customers WHERE status = 'ACTIVE' ORDER BY code_number DESC LIMIT 26`,
    'newest, scope OWN': `SELECT id FROM customers WHERE status = 'ACTIVE' AND owner_id = '${owner}' ORDER BY code_number DESC LIMIT 26`,
    'name, page 2': `SELECT id FROM customers WHERE status = 'ACTIVE' AND (name_key > 'perf company 5' OR (name_key = 'perf company 5' AND id > '00000000-0000-0000-0000-000000000000')) ORDER BY name_key, id LIMIT 26`,
    lastActivity: `SELECT id FROM customers WHERE status = 'ACTIVE' ORDER BY last_activity_at DESC, id DESC LIMIT 26`,
    'search, rare': `SELECT id FROM customers WHERE status = 'ACTIVE' AND search_text LIKE '%buyer123457@%' ORDER BY code_number DESC LIMIT 26`,
    'search, common': `SELECT id FROM customers WHERE status = 'ACTIVE' AND search_text LIKE '%surat%' ORDER BY code_number DESC LIMIT 26`,
    'search, contact email': `SELECT id FROM customers WHERE status = 'ACTIVE' AND search_text LIKE '%contact.1234@%' ORDER BY code_number DESC LIMIT 26`,
    'count, all active': `SELECT count(*) FROM customers WHERE status = 'ACTIVE'`,
    'count, search': `SELECT count(*) FROM customers WHERE status = 'ACTIVE' AND search_text LIKE '%mumbai%'`,
  };
  for (const [label, sql] of Object.entries(plans)) {
    const plan = (await q(`EXPLAIN (ANALYZE, BUFFERS) ${sql}`)).rows.map((r) => r['QUERY PLAN']);
    console.log(`\n== ${label}: ${plan.at(-1)}\n${plan.slice(0, 6).join('\n')}`);
  }
} finally {
  await q('ALTER TABLE customers ENABLE TRIGGER audit');
  await q('ALTER TABLE customer_contacts ENABLE TRIGGER audit');
  await db.end();
}
```

Run it after an e2e run: `node scripts/perf-customers.mjs`. Read the plans:

- every page query must be an index scan (`customers_status_code_number_idx`, `customers_status_name_key_id_idx`, `customers_status_last_activity_at_id_idx`) or a bitmap scan on `customers_search_text_trgm_idx`, never a `Seq Scan`;
- target: under 100 ms per page and under 300 ms for count, on the database's own clock (`Execution Time`), not counting the network.

If a target is missed, record the plan and the time in the commit message and tell the user. Don't tune blind: a Supabase free tier runs on shared CPU, so its numbers are a floor, not the production figure.

- [ ] **Step 2: Full verification.**

```bash
npx tsc --noEmit && npm run lint && npx vitest run
PRISMA_USER_CONSENT_FOR_DANGEROUS_AI_ACTION="yes" npm run test:e2e
```

Expected: all unit tests pass; e2e = foundation + Phase 2 + all Phase 3 tests pass.

- [ ] **Step 3: Apply to the app database.** The migration is additive: new tables and columns, `audit_row()` replaced, one "Lead" value. Nothing is dropped.

```bash
npx prisma migrate status   # expect: 1 migration not yet applied
npx prisma migrate deploy
npm run seed                # roles re-synced; Type already has values, so the seed adds none (the migration added "Lead")
```

Then smoke the running API against it:

- `GET /settings/customer-code` → `{ prefix: 'CUST-', suffix: '', minDigits: 4, nextNumber: 1, preview: 'CUST-0001' }`;
- `GET /lookups/type` → "Lead" first;
- `/docs` lists `/customers`, `/customers/{id}/contacts`, `/customers/{id}/events`, `/customers/import`, `/customers/export` and `/settings/customer-code`.

- [ ] **Step 4: Tracker.** In `docs/TASKS.md`, replace the Phase 3 section with:

```markdown
## Phase 3: Customers
Spec: [specs/2026-12-18-phase-3-customers-design.md](specs/2026-12-18-phase-3-customers-design.md) · Plan: [plans/2026-12-18-phase-3-customers.md](plans/2026-12-18-phase-3-customers.md)

- [x] Customer record with every field of the old CRM; auto codes from a sequence, format in Settings (`/settings/customer-code`, e.g. `CUST-0001`, `TY001335`); personal stars
- [x] Contacts (many per customer, one primary)
- [x] Statuses: Active, Public Pool, Recycle Box (30-day purge); transfer, release, claim, restore, bulk actions
- [x] Timeline: system events and notes (note, call, meeting, visit)
- [x] List: trigram search, filters, keyset paging per sort, data scope, separate count; sized for ~1M customers
- [x] CSV import (dry run, all or nothing, 50k rows) and streamed export (both audited)
```

In the Phase 6 section, change the heading to `## Phase 6: Files` and delete the line `- [ ] One-time data migration from Supabase` (the user has no old data to migrate).

Tick each item only if its tests passed in Step 2.

- [ ] **Step 5: Commit.**

```bash
git add scripts/perf-customers.mjs docs/TASKS.md
git commit -m "docs: Phase 3 complete; scale check script"
```

---

## Self-review notes

**Spec coverage:**

| Spec section | Task |
|---|---|
| §1 decisions | 1 (schema), 3 (required name, default Type), 5 (pool, Recycle Box), 7 (no code column on import) |
| §2.1 `number_series`, §6 code settings | 1, 2 |
| §2.2 `customers` (code trigger, generated columns, CHECK, indexes) | 1 |
| §2.3 contacts, §5.2 | 1 (table, primary index, `contacts_text`), 6 |
| §2.4 stars, §5.3 | 1, 3 (service), 4 (tests) |
| §2.5 events, §5.1 timeline | 1, 3 (CREATED, UPDATED), 5 (status events), 6 (notes, contact events, reading) |
| §2.6 retention, "Lead", seed | 1, 5 |
| §3.1 visibility, 404 not 403 | 3 (`customer-access.ts`), 4, 5 |
| §3.2 actions and guarded updates | 5 |
| §3.3 bulk | 5 |
| §4.1 list, search, sorts, cursor, row shape | 3 (code), 4 (tests) |
| §4.2 count, §4.3 detail | 3, 4 |
| §7.1 import | 7 |
| §7.2 export | 8 |
| §8 purge | 5 |
| §9 error codes, event-log actions | 1 (codes); 2, 7, 8 (`settings.customer_code.next_number_changed`, `customer.imported`, `customer.exported`) |
| §10 tests, scale check | each task; 9 (`scripts/perf-customers.mjs`) |

**Checked against the code:**

- `scopeWhere()` returns `{}`, `{ ownerId }` or `{ owner: { departmentId: { in } } }`, so an ownerless customer is in scope only for ALL, as spec §3.1 needs.
- `hasPermission(user, permission)`; `PrismaService.{base, db, tx}`; `AuditService.log({ action, entity, entityId, meta })`; `Page(items, nextCursor)`; `RawResponse()`.
- `DEFAULT_CODE` and `HttpErrorFilter`: details pass through unchanged, and a bare 413 takes `DEFAULT_CODE[413]`.
- `ISO_COUNTRY_CODES` and `seedLookups()` (fills empty lists only).
- The harness's `startApp()`, `createUser()`, `login()`, `as()`, `errorOf()` and `lastAudit()`.
- `audit_row()` is copied verbatim from the init migration; the only changes are `noise` (`last_activity_at`) and `derived`.

**Facts relied on, checked during planning:**

- Prisma's `contains` does not escape `%` or `_` (a `%` search matched every user), hence `escapeLike()`.
- multer 2 ships with `@nestjs/platform-express` and turns `LIMIT_FILE_SIZE` into a 413.
- `@types/multer` is not installed, hence `UploadedCsv`.
- Both databases have `search_path = public, extensions` and `pg_trgm` 1.6 available.

**Known ceilings** (marked `ponytail:` in the code where they live):

- `setval` for `nextNumber` is not atomic with a concurrent insert.
- A transfer's timeline "from" is read just before the guarded update.
- One import is one transaction: 50,000 rows per file, no background job (spec §11).
