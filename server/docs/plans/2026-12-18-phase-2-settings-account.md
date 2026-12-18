# Phase 2: Settings, Dropdown Lists, Profile and Devices: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build company settings, the generic dropdown lists, the user profile, login history with IP location, and device management with remote sign-out.

**Architecture:** There are two new Nest modules:

- **`SettingsModule`:** company settings and the dropdown lists.
- **`AccountModule`:** profile, login history, location lookup and devices.

Data lives in four new Postgres tables (one migration). Changes to settings and to dropdown values reach the Phase 1 event log through the existing `audit_row()` trigger.

Login rows are written in two places:

- **Successful sign-ins and 2FA results:** a listener on `AuthenticationEvents`.
- **Wrong passwords:** `AuthController.login` writes those itself.

IP locations come from api.country.is in the background, so a sign-in never waits on them. Devices are the existing `sessions` rows, managed through `SessionService`.

**Tech Stack:** NestJS 12 (ESM) · Prisma 7 (`@prisma/adapter-pg`) · PostgreSQL · Zod 4 · `@nestjs/authentication` / `@nestjs/authorization` · Vitest + supertest.

**Spec:** [docs/specs/2026-12-18-phase-2-settings-account-design.md](../specs/2026-12-18-phase-2-settings-account-design.md)

## Global Constraints

- ESM: relative imports end in `.js`; tests use `vi.fn()`; no `__dirname`.
- Every response goes through the Phase 1 envelope. Domain errors are `throw new AppError(status, ErrorCode.X, message, details?)` from `src/common/errors.ts`.
- Writes that must reach the event log with an actor go through `prisma.db` or `prisma.tx()`. `prisma.base` is for reads and for tables without the audit trigger.
- Every table has `created_at` + `updated_at` (`@default(now()) @updatedAt`) and a `touch_updated_at` trigger.
- Input is validated with Zod through `@Body({ schema })`, `@Query({ schema })` and `@Param(name, { schema })`; no DTO classes.
- Signed-in routes carry `@ApiCookieAuth()`, and every route needs `@Can…`, `@RequirePermission(…)` or `@Public()`, because authorization denies by default.
- No new npm dependencies.
- Location lookups: `https://api.country.is/{ip}?fields=city,subdivision`, 3 s timeout, 24 h cache, private IPs skipped, never throws. Tests never call it.
- Commits carry **no** AI or co-author attribution lines.
- Format with `npx prettier --write <files>`. Before every commit, `npx tsc --noEmit` and `npm run lint` must be clean.
- e2e: `PRISMA_USER_CONSENT_FOR_DANGEROUS_AI_ACTION="yes" npm run test:e2e`. The consent the user gave on 2026-12-18 covers resetting `topcity_test` only.

---

## File map

| File | Responsibility |
|---|---|
| `src/app.setup.ts` (new) | `configureApp()`: the HTTP setup shared by `main.ts` and the e2e harness |
| `test/harness.ts` (new) | boots the app on the test DB; shared e2e helpers |
| `test/phase2.e2e-spec.ts` (new) | Phase 2 e2e tests |
| `prisma/migrations/20261218150000_phase2_settings_account/migration.sql` (new) | Phase 2 tables, indexes and triggers |
| `src/settings/lookup-lists.ts` (new) | list slugs, ISO country codes, starter values, `seedLookups()` |
| `src/settings/lookups.service.ts` / `lookups.controller.ts` (new) | `/lookups/:list` |
| `src/settings/company-settings.service.ts` / `settings.controller.ts` (new) | `/settings` |
| `src/settings/settings.module.ts` (new) | |
| `src/account/user-agent.ts` (new) | `parseUserAgent()` |
| `src/account/geoip.service.ts` (new) | `GeoIpService`, `normalizeIp()`, `isPublicIp()` |
| `src/account/location.ts` (new) | `locationView()` response shape |
| `src/account/login-history.service.ts` / `login-history.listener.ts` / `login-history.job.ts` (new) | login rows, location fill-in, retention |
| `src/account/profile.service.ts` / `devices.service.ts` (new) | `/me` profile; sessions |
| `src/account/account.controller.ts` / `user-activity.controller.ts` (new) | `/me…` and `/users/:id/{logins,sessions}` |
| `src/account/account.module.ts` (new) | |
| `src/auth/me.controller.ts` | `GET /me` moves out; `POST /me/password` added |
| `src/auth/credentials.service.ts` | `changePassword()` |
| `src/auth/auth.controller.ts` | records failed password logins |
| `src/users/users.repository.ts` | `findPasswordHash()`, `findStatusByEmail()` |
| `src/rbac/permission.policy.ts` | `hasPermission()` helper |
| `src/common/errors.ts`, `src/config/env.ts`, `src/app.module.ts`, `src/main.ts`, `src/seed.ts`, `vitest.config.e2e.ts`, `test/foundation.e2e-spec.ts` | wiring |

---

### Task 1: Shared app setup, e2e harness, error codes, `GEOIP_ENABLED`

**Files:**
- Create: `src/app.setup.ts`, `test/harness.ts`
- Modify: `src/main.ts`, `test/foundation.e2e-spec.ts`, `vitest.config.e2e.ts`, `src/common/errors.ts`, `src/config/env.ts`, `src/config/env.spec.ts`

**Interfaces:**
- Produces:
  - `configureApp(app: NestExpressApplication, webOrigin: string): void`
  - `startApp(): Promise<{ app, prisma, mail, roles, adminId, adminCookie }>`
  - helpers `login(email, password, headers?)`, `as(cookie, headers?)`, `anon(headers?)`, `cookieOf(res)`, `errorOf(res)`, `lastAudit(where)`, plus `WEB`, `TEST_DB`, `hasher`
  - `ErrorCode.{INVALID_CURRENT_PASSWORD, PASSWORD_NOT_SET, SESSION_NOT_FOUND, LOOKUP_NOT_FOUND}`
  - `Env.GEOIP_ENABLED: boolean`

- [ ] **Step 1: Failing env test.** Append to `src/config/env.spec.ts` inside `describe('validateEnv')`:

```ts
  it('GEOIP_ENABLED defaults to true and parses "false"', () => {
    expect(validateEnv(base).GEOIP_ENABLED).toBe(true);
    expect(validateEnv({ ...base, GEOIP_ENABLED: 'false' }).GEOIP_ENABLED).toBe(false);
  });
```

Run `npx vitest run src/config/env.spec.ts`. Expected: FAIL (`GEOIP_ENABLED` undefined).

- [ ] **Step 2: Env + error codes.** In `src/config/env.ts`, add after `MAIL_FROM`:

```ts
    /** IP → country lookups (api.country.is) for login history. "false" turns them off. */
    GEOIP_ENABLED: z.stringbool().default(true),
```

In `src/common/errors.ts`, add before the closing `} as const;` of `ErrorCode`:

```ts
  // profile & devices
  INVALID_CURRENT_PASSWORD: 'INVALID_CURRENT_PASSWORD',
  PASSWORD_NOT_SET: 'PASSWORD_NOT_SET',
  SESSION_NOT_FOUND: 'SESSION_NOT_FOUND',
  // settings
  LOOKUP_NOT_FOUND: 'LOOKUP_NOT_FOUND',
```

Run `npx vitest run src/config src/openapi.spec.ts`. Expected: PASS. The openapi spec compares its `errorCode` enum with `Object.values(ErrorCode)`, so it stays green.

- [ ] **Step 3: `src/app.setup.ts`.**

```ts
import type { NestExpressApplication } from '@nestjs/platform-express';
import { createValidationPipe } from './common/api-response.js';
import { requestContextMiddleware } from './common/request-context.js';

/** The HTTP setup main.ts and the e2e harness share, so tests exercise the real one. */
export function configureApp(app: NestExpressApplication, webOrigin: string) {
  // First: every response, refused ones included, carries X-Request-Id.
  app.use(requestContextMiddleware);
  // ponytail: one proxy hop (Cloud Run / a load balancer); adjust to the real number of hops.
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.enableCors({ origin: [webOrigin], credentials: true });
  app.enableCsrfProtection({ trustedOrigins: [webOrigin] });
  app.useGlobalPipes(createValidationPipe());
}
```

Replace the body of `bootstrap()` in `src/main.ts` with:

```ts
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  configureApp(app, process.env.WEB_ORIGIN!); // validated by ConfigModule during create()
  app.enableShutdownHooks();
  setupOpenApi(app, process.env.npm_package_version ?? '0.0.0');
  await app.listen(process.env.PORT ?? 3000);
```

Imports: `import { configureApp } from './app.setup.js';`. Drop the `createValidationPipe` and `requestContextMiddleware` imports.

- [ ] **Step 4: `test/harness.ts`.** Move the setup out of `test/foundation.e2e-spec.ts`. The `dbIdentity` guard, env, reset, module overrides, roles and admin are the same code as today:

```ts
/**
 * Boots the app on TEST_DATABASE_URL for e2e tests. The database is RESET first.
 * One app per test file; files run one at a time (vitest.config.e2e.ts).
 */
import 'dotenv/config';
import { execSync } from 'node:child_process';
import type { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { PasswordHasher } from '@nestjs/authentication';
import { InMemoryMailTransport, MailTransport } from '@nestjs/mail';
import { ThrottlerGuard } from '@nestjs/throttler';
import request from 'supertest';
import { expect } from 'vitest';

export const TEST_DB = process.env.TEST_DATABASE_URL;
export const WEB = 'http://localhost:5173';
export const hasher = new PasswordHasher({ logN: 10 });
type Headers = Record<string, string>;

/** host + database name: pooled (6543) and direct (5432) URLs of one database must match. */
const dbIdentity = (url?: string) => {
  if (!url) return undefined;
  const u = new URL(url);
  return `${u.hostname}${u.pathname}`;
};

let app: INestApplication;
let prisma: any; // PrismaService

export async function startApp() {
  const real = [process.env.DATABASE_URL, process.env.DIRECT_URL].map(dbIdentity);
  if (real.includes(dbIdentity(TEST_DB)))
    throw new Error('TEST_DATABASE_URL names the same database as DATABASE_URL/DIRECT_URL. The test database is reset: use a separate one.');
  Object.assign(process.env, {
    DATABASE_URL: TEST_DB,
    DIRECT_URL: TEST_DB,
    APP_URL: 'http://localhost:3000',
    WEB_ORIGIN: WEB,
    ENCRYPTION_KEY: 'test-encryption-key-0123456789abcdef',
    NODE_ENV: 'test',
  });
  delete process.env.GOOGLE_CLIENT_ID;
  delete process.env.RESEND_API_KEY;
  execSync('npx prisma migrate reset --force', { stdio: 'inherit', env: process.env });

  const { AppModule } = await import('../src/app.module.js');
  const { PrismaService } = await import('../src/prisma/prisma.service.js');
  const { configureApp } = await import('../src/app.setup.js');
  const { BUILT_IN_ROLES } = await import('../src/rbac/permissions.js');

  const mail = new InMemoryMailTransport();
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PasswordHasher)
    .useValue(hasher)
    .overrideProvider(MailTransport)
    .useValue(mail)
    .overrideGuard(ThrottlerGuard)
    .useValue({ canActivate: () => true })
    .compile();
  app = moduleRef.createNestApplication<NestExpressApplication>();
  configureApp(app as NestExpressApplication, WEB);
  await app.init();
  prisma = app.get(PrismaService);

  const roles: Record<string, { id: string }> = {};
  for (const r of BUILT_IN_ROLES) {
    roles[r.name] = await prisma.base.role.create({
      data: { name: r.name, description: r.description, dataScope: r.dataScope, permissions: [...r.permissions], isSystem: true },
    });
  }
  const admin = await prisma.base.user.create({
    data: { email: 'admin@topcity.test', name: 'Admin', roleId: roles.Admin!.id, status: 'ACTIVE', passwordHash: await hasher.hash('admin-password') },
  });
  const adminCookie = await login('admin@topcity.test', 'admin-password');
  return { app, prisma, mail, roles, adminId: admin.id as string, adminCookie };
}

/** An ACTIVE user with a password, for tests that need more accounts. */
export async function createUser(email: string, roleId: string, password = 'user-password') {
  const user = await prisma.base.user.create({
    data: { email, name: email.split('@')[0], roleId, status: 'ACTIVE', passwordHash: await hasher.hash(password) },
  });
  return user.id as string;
}

const send = (req: request.Test, headers: Headers) => {
  for (const [k, v] of Object.entries(headers)) req.set(k, v);
  return req;
};

/** Signs in by password and returns the session cookie. */
export async function login(email: string, password: string, headers: Headers = {}) {
  const res = await send(request(app.getHttpServer()).post('/auth/login').set('Origin', WEB), headers).send({ email, password }).expect(200);
  return cookieOf(res);
}
export const cookieOf = (res: request.Response) => ([res.headers['set-cookie']].flat()[0] as string).split(';')[0]!;
export const as = (cookie: string, headers: Headers = {}) => ({
  get: (url: string) => send(request(app.getHttpServer()).get(url).set('Cookie', cookie), headers),
  post: (url: string, body?: object) => send(request(app.getHttpServer()).post(url).set('Cookie', cookie).set('Origin', WEB), headers).send(body),
  patch: (url: string, body?: object) => send(request(app.getHttpServer()).patch(url).set('Cookie', cookie).set('Origin', WEB), headers).send(body),
  delete: (url: string, body?: object) => send(request(app.getHttpServer()).delete(url).set('Cookie', cookie).set('Origin', WEB), headers).send(body),
});
export const anon = (headers: Headers = {}) => ({
  get: (url: string) => send(request(app.getHttpServer()).get(url), headers),
  post: (url: string, body?: object) => send(request(app.getHttpServer()).post(url).set('Origin', WEB), headers).send(body),
});
/** Asserts the error envelope and returns its errorCode. */
export const errorOf = (res: request.Response) => {
  expect(res.body).toMatchObject({ success: false, statusCode: res.status });
  return res.body.errorCode as string;
};
export const lastAudit = (where: object) => prisma.base.auditLog.findFirst({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] });
```

- [ ] **Step 5: Foundation spec uses the harness.** In `test/foundation.e2e-spec.ts`:
  1. Delete the `dbIdentity` const, the `hasher` const, the `login` / `cookieOf` / `as` / `anon` / `errorOf` / `lastAudit` definitions, and the whole body of the outer `beforeAll` (guard, env, reset, module, roles, admin).
  2. Drop the imports that are now unused: `execSync`, `Test`, `PasswordHasher`, `MailTransport`, `ThrottlerGuard`, `'dotenv/config'`.
  3. Keep `totp()`, `currentStep()` and all tests unchanged.
  4. Add:

```ts
import { anon, as, cookieOf, errorOf, lastAudit, login, startApp, TEST_DB, WEB } from './harness.js';
```

  and make the outer `beforeAll`:

```ts
  beforeAll(async () => {
    ({ app, prisma, mail, roles, adminId, adminCookie } = await startApp());
  });
```

  `describe.skipIf(!TEST_DB)` and the `let app/prisma/mail/roles/adminCookie/adminId` declarations stay. `WEB` is still used by tests that call `request(app.getHttpServer())` directly.

- [ ] **Step 6: Run test files one at a time.** Both files reset the same database. In `vitest.config.e2e.ts`, add to `test`:

```ts
    // Every e2e file resets the one test database: never run two at once.
    fileParallelism: false,
```

- [ ] **Step 7: Verify.** Run `npx tsc --noEmit && npm run lint && npx vitest run`, then `PRISMA_USER_CONSENT_FOR_DANGEROUS_AI_ACTION="yes" npm run test:e2e`. Expected: all unit tests pass; e2e 40/40.

- [ ] **Step 8: Commit.**

```bash
git add src/app.setup.ts src/main.ts src/common/errors.ts src/config test/harness.ts test/foundation.e2e-spec.ts vitest.config.e2e.ts
git commit -m "refactor(server): shared app setup and e2e harness; Phase 2 error codes and GEOIP_ENABLED"
```

---

### Task 2: Schema and migration

**Files:**
- Modify: `prisma/schema.prisma`
- Create: `prisma/migrations/20261218150000_phase2_settings_account/migration.sql`

**Interfaces:**
- Produces: Prisma models `companySettings`, `lookupValue`, `loginEvent`, `ipLocation`; enums `LookupList`, `LocationStatus`; `User.phone`, `User.avatarUrl`.

- [ ] **Step 1: Schema.** In `prisma/schema.prisma`, add the enums after `ActorType`:

```prisma
enum LookupList {
  TYPE
  SOURCE
  GRADE
  BUSINESS_TYPE
  COUNTRY
}

enum LocationStatus {
  PENDING
  RESOLVED
  UNKNOWN
}
```

In `model User`, add after `googleSub`:

```prisma
  phone        String?
  avatarUrl    String?     @map("avatar_url")
```

and after `invites Invite[]`:

```prisma
  loginEvents LoginEvent[]
```

Append the models:

```prisma
/// Single row (id = 1, CHECK in the migration). Audited.
model CompanySettings {
  id          Int      @id @default(1)
  crmName     String   @default("TopCity Light CRM") @map("crm_name")
  logoUrl     String?  @map("logo_url")
  legalName   String?  @map("legal_name")
  address     String?
  city        String?
  state       String?
  postalCode  String?  @map("postal_code")
  countryCode String?  @map("country_code")
  phone       String?
  email       String?
  website     String?
  timezone    String   @default("Asia/Kolkata")
  createdAt   DateTime @default(now()) @map("created_at") @db.Timestamptz
  updatedAt   DateTime @default(now()) @updatedAt @map("updated_at") @db.Timestamptz

  @@map("company_settings")
}

/// Values of the dropdown lists. Unique per list: lower(name), and code when set (raw indexes in the migration). Audited.
model LookupValue {
  id        String     @id @default(uuid()) @db.Uuid
  list      LookupList
  name      String
  code      String?
  isActive  Boolean    @default(true) @map("is_active")
  sortOrder Int        @default(0) @map("sort_order")
  createdAt DateTime   @default(now()) @map("created_at") @db.Timestamptz
  updatedAt DateTime   @default(now()) @updatedAt @map("updated_at") @db.Timestamptz

  @@index([list, sortOrder])
  @@map("lookup_values")
}

/// One row per sign-in step. Kept 12 months (LoginHistoryJob).
model LoginEvent {
  id             BigInt         @id @default(autoincrement())
  userId         String         @map("user_id") @db.Uuid
  user           User           @relation(fields: [userId], references: [id], onDelete: Cascade)
  at             DateTime       @default(now()) @db.Timestamptz
  success        Boolean
  method         String
  mfaPending     Boolean        @default(false) @map("mfa_pending")
  failureReason  String?        @map("failure_reason")
  ip             String?        @db.Inet
  userAgent      String?        @map("user_agent")
  browser        String?
  os             String?
  deviceType     String         @default("unknown") @map("device_type")
  locationStatus LocationStatus @default(PENDING) @map("location_status")
  countryCode    String?        @map("country_code")
  region         String?
  city           String?
  createdAt      DateTime       @default(now()) @map("created_at") @db.Timestamptz
  updatedAt      DateTime       @default(now()) @updatedAt @map("updated_at") @db.Timestamptz

  @@index([userId, id(sort: Desc)])
  @@index([at])
  @@map("login_events")
}

/// api.country.is answers, reused for 24 h.
model IpLocation {
  ip          String         @id @db.Inet
  status      LocationStatus
  countryCode String?        @map("country_code")
  region      String?
  city        String?
  fetchedAt   DateTime       @map("fetched_at") @db.Timestamptz
  createdAt   DateTime       @default(now()) @map("created_at") @db.Timestamptz
  updatedAt   DateTime       @default(now()) @updatedAt @map("updated_at") @db.Timestamptz

  @@map("ip_locations")
}
```

Run `npx prisma format && npx prisma validate`. Expected: valid.

- [ ] **Step 2: Generate the migration from the committed schema.** No database is needed. Write the file without a BOM; the Bash heredoc and Node are fine, PowerShell `Set-Content` is not.

```bash
M=prisma/migrations/20261218150000_phase2_settings_account
mkdir -p $M
git show HEAD:server/prisma/schema.prisma > "$TEMP/schema.prev.prisma"
npx prisma migrate diff --from-schema "$TEMP/schema.prev.prisma" --to-schema prisma/schema.prisma --script > $M/migration.sql
cat >> $M/migration.sql <<'SQL'

-- ===========================================================================
-- Hand-written (Phase 2 spec §2)
-- ===========================================================================

ALTER TABLE company_settings ADD CONSTRAINT company_settings_single_row CHECK (id = 1);
INSERT INTO company_settings (id) VALUES (1);

CREATE UNIQUE INDEX lookup_values_list_name_key ON lookup_values (list, lower(name));
CREATE UNIQUE INDEX lookup_values_list_code_key ON lookup_values (list, code) WHERE code IS NOT NULL;

CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON company_settings FOR EACH ROW EXECUTE FUNCTION audit_row();
CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON lookup_values    FOR EACH ROW EXECUTE FUNCTION audit_row();

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['company_settings','lookup_values','login_events','ip_locations'] LOOP
    EXECUTE format('CREATE TRIGGER touch_updated_at BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION touch_updated_at()', t);
  END LOOP;
END $$;
SQL
head -c 3 $M/migration.sql | od -c | head -1   # must start with "-" "-", not a BOM
grep -c "CREATE TABLE" $M/migration.sql          # 4
npx prisma generate
```

Review the generated SQL. It must contain four `CREATE TABLE` statements, `ALTER TABLE "users" ADD COLUMN "phone"…, ADD COLUMN "avatar_url"…`, the two enums and the `login_events_user_id_fkey`. **No** `DROP` statements.

- [ ] **Step 3: Verify with the e2e suite.** It applies both migrations to a fresh database, and the existing "every table has created_at and updated_at" test covers the new tables. Run `npx tsc --noEmit && PRISMA_USER_CONSENT_FOR_DANGEROUS_AI_ACTION="yes" npm run test:e2e`. Expected: 40/40.

- [ ] **Step 4: Commit.**

```bash
git add prisma/schema.prisma prisma/migrations/20261218150000_phase2_settings_account
git commit -m "feat(server): Phase 2 schema - company settings, lookup values, login events, IP locations"
```

---

### Task 3: Dropdown lists (`/lookups/:list`)

**Files:**
- Create: `src/settings/lookup-lists.ts`, `src/settings/lookup-lists.spec.ts`, `src/settings/lookups.service.ts`, `src/settings/lookups.controller.ts`, `src/settings/settings.module.ts`, `test/phase2.e2e-spec.ts`
- Modify: `src/rbac/permission.policy.ts`, `src/app.module.ts`, `src/seed.ts`, `test/harness.ts`, `docs/specs/2026-12-18-phase-2-settings-account-design.md` (§2.2 seed sentence)

**Interfaces:**
- Consumes:
  - `prisma.db.lookupValue`, `ErrorCode.LOOKUP_NOT_FOUND` (Tasks 1 and 2)
  - `startApp`, `createUser`, `as`, `anon`, `errorOf`, `lastAudit` (harness)
- Produces:
  - `LOOKUP_SLUGS`, `listFromSlug(slug): LookupList | undefined`
  - `ISO_COUNTRY_CODES: string[]`, `countryName(code): string`
  - `seedLookups(prisma: PrismaClient): Promise<number>`
  - `hasPermission(user, permission): boolean`
  - `SettingsModule`

- [ ] **Step 1: Failing unit test** `src/settings/lookup-lists.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { countryName, ISO_COUNTRY_CODES, listFromSlug, lookupSeedRows } from './lookup-lists.js';

describe('lookup lists', () => {
  it('maps URL slugs to lists and rejects anything else', () => {
    expect(listFromSlug('business-type')).toBe('BUSINESS_TYPE');
    expect(listFromSlug('country')).toBe('COUNTRY');
    expect(listFromSlug('BUSINESS_TYPE')).toBeUndefined();
    expect(listFromSlug('toString')).toBeUndefined();
  });

  it('has the 249 ISO 3166-1 countries with English names', () => {
    expect(ISO_COUNTRY_CODES).toHaveLength(249);
    expect(new Set(ISO_COUNTRY_CODES).size).toBe(249);
    expect(countryName('IN')).toBe('India');
    expect(countryName('AE')).toBe('United Arab Emirates');
  });

  it('seed rows cover every list, countries with codes', () => {
    const rows = lookupSeedRows();
    expect(new Set(rows.map((r) => r.list))).toEqual(new Set(['TYPE', 'SOURCE', 'GRADE', 'BUSINESS_TYPE', 'COUNTRY']));
    expect(rows.filter((r) => r.list === 'COUNTRY').every((r) => r.code && r.name)).toBe(true);
  });
});
```

Run `npx vitest run src/settings`. Expected: FAIL (module not found).

- [ ] **Step 2: `src/settings/lookup-lists.ts`.**

```ts
import type { PrismaClient } from '../generated/prisma/client.js';
import type { LookupList } from '../generated/prisma/enums.js';

/** URL slug → list (`/lookups/business-type`). */
export const LOOKUP_SLUGS = {
  type: 'TYPE',
  source: 'SOURCE',
  grade: 'GRADE',
  'business-type': 'BUSINESS_TYPE',
  country: 'COUNTRY',
} as const satisfies Record<string, LookupList>;

export function listFromSlug(slug: string): LookupList | undefined {
  return Object.hasOwn(LOOKUP_SLUGS, slug) ? LOOKUP_SLUGS[slug as keyof typeof LOOKUP_SLUGS] : undefined;
}

/** ISO 3166-1 alpha-2: the 249 officially assigned codes. */
export const ISO_COUNTRY_CODES = (
  'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ ' +
  'CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR ' +
  'GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP ' +
  'KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT ' +
  'MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW ' +
  'SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG ' +
  'UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW'
).split(' ');

const regionNames = new Intl.DisplayNames('en', { type: 'region' });
export const countryName = (code: string) => regionNames.of(code) ?? code;

/** Starting values. Admins rename, reorder, deactivate or delete them freely. */
const STARTER: Record<Exclude<LookupList, 'COUNTRY'>, string[]> = {
  TYPE: ['Customer', 'Prospect', 'Supplier'],
  SOURCE: ['Website', 'Referral', 'Exhibition', 'Cold call'],
  GRADE: ['A', 'B', 'C'],
  BUSINESS_TYPE: ['Retailer', 'Wholesaler', 'Distributor', 'Manufacturer'],
};

export function lookupSeedRows(): { list: LookupList; name: string; code: string | null; sortOrder: number }[] {
  return [
    ...Object.entries(STARTER).flatMap(([list, names]) =>
      names.map((name, i) => ({ list: list as LookupList, name, code: null, sortOrder: i })),
    ),
    ...ISO_COUNTRY_CODES.map((code) => ({ list: 'COUNTRY' as const, name: countryName(code), code, sortOrder: 0 })),
  ];
}

/**
 * Fills each EMPTY list with its starting values. A list that already has values is left
 * alone, so re-running the seed never undoes an admin's renames or deletions.
 */
export async function seedLookups(prisma: PrismaClient): Promise<number> {
  const rows = lookupSeedRows();
  let added = 0;
  for (const list of new Set(rows.map((r) => r.list))) {
    if (await prisma.lookupValue.count({ where: { list } })) continue;
    added += (await prisma.lookupValue.createMany({ data: rows.filter((r) => r.list === list) })).count;
  }
  return added;
}
```

Run `npx vitest run src/settings`. Expected: PASS.

- [ ] **Step 3: `hasPermission` helper.** In `src/rbac/permission.policy.ts`, add above the class and use it in `has()`:

```ts
/** Active user whose role grants `permission`. For checks inside a handler (e.g. an optional query flag). */
export const hasPermission = (user: AuthUser | null, permission: Permission): boolean =>
  !!user && user.status === 'ACTIVE' && user.role.permissions.includes(permission);
```

```ts
  has(user: AuthUser | null, permission: Permission): boolean {
    return hasPermission(user, permission);
  }
```

- [ ] **Step 4: Service `src/settings/lookups.service.ts`.**

```ts
import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { AppError, ErrorCode } from '../common/errors.js';
import type { LookupList } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { listFromSlug } from './lookup-lists.js';

const name = z.string().trim().min(1).max(100);
const code = z.string().trim().min(1).max(20).nullable();
const sortOrder = z.number().int().min(0).max(100_000);

export const lookupCreateSchema = z.object({ name, code: code.default(null), sortOrder: sortOrder.default(0) });
export const lookupUpdateSchema = z.object({
  name: name.optional(),
  code: code.optional(),
  sortOrder: sortOrder.optional(),
  isActive: z.boolean().optional(),
});
export const lookupQuerySchema = z.object({ all: z.stringbool().default(false) });

const select = { id: true, name: true, code: true, isActive: true, sortOrder: true } as const;

@Injectable()
export class LookupsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Active values in display order; `all` adds the inactive ones. */
  list(slug: string, all: boolean) {
    const list = this.resolve(slug);
    return this.prisma.base.lookupValue.findMany({
      where: { list, ...(all ? {} : { isActive: true }) },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      select,
    });
  }

  /** A duplicate name or code hits a unique index: 409 ALREADY_EXISTS (HttpErrorFilter). */
  create(slug: string, input: z.infer<typeof lookupCreateSchema>) {
    return this.prisma.db.lookupValue.create({ data: { list: this.resolve(slug), ...input }, select });
  }

  async update(slug: string, id: string, input: z.infer<typeof lookupUpdateSchema>) {
    await this.find(slug, id);
    return this.prisma.db.lookupValue.update({ where: { id }, data: input, select });
  }

  /** Values used by records are protected by their foreign keys: 409 IN_USE. */
  async remove(slug: string, id: string) {
    await this.find(slug, id);
    await this.prisma.db.lookupValue.delete({ where: { id } });
  }

  private resolve(slug: string): LookupList {
    const list = listFromSlug(slug);
    if (!list) throw new AppError(404, ErrorCode.LOOKUP_NOT_FOUND, `Unknown list: ${slug}`);
    return list;
  }

  /** The id must belong to the list in the URL. */
  private async find(slug: string, id: string) {
    const found = await this.prisma.base.lookupValue.findFirst({ where: { id, list: this.resolve(slug) }, select: { id: true } });
    if (!found) throw new AppError(404, ErrorCode.LOOKUP_NOT_FOUND, 'Value not found in this list');
  }
}
```

- [ ] **Step 5: Controller `src/settings/lookups.controller.ts`.**

```ts
import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { ApiCookieAuth, ApiParam } from '@nestjs/swagger';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth-user.js';
import { AppError, ErrorCode } from '../common/errors.js';
import { hasPermission, RequirePermission } from '../rbac/permission.policy.js';
import { LOOKUP_SLUGS } from './lookup-lists.js';
import { lookupCreateSchema, lookupQuerySchema, LookupsService, lookupUpdateSchema } from './lookups.service.js';

const id = z.uuid();

@ApiCookieAuth()
@ApiParam({ name: 'list', enum: Object.keys(LOOKUP_SLUGS) })
@Controller('lookups')
export class LookupsController {
  constructor(private readonly lookups: LookupsService) {}

  @Get(':list')
  @Can.Anyone()
  list(
    @Param('list') list: string,
    @Query({ schema: lookupQuerySchema }) query: z.infer<typeof lookupQuerySchema>,
    @CurrentUser() user: AuthUser,
  ) {
    if (query.all && !hasPermission(user, 'settings.manage'))
      throw new AppError(403, ErrorCode.FORBIDDEN, 'Inactive values are visible to settings managers only');
    return this.lookups.list(list, query.all);
  }

  @Post(':list')
  @RequirePermission('settings.manage')
  create(@Param('list') list: string, @Body({ schema: lookupCreateSchema }) body: z.infer<typeof lookupCreateSchema>) {
    return this.lookups.create(list, body);
  }

  @Patch(':list/:id')
  @RequirePermission('settings.manage')
  update(
    @Param('list') list: string,
    @Param('id', { schema: id }) valueId: string,
    @Body({ schema: lookupUpdateSchema }) body: z.infer<typeof lookupUpdateSchema>,
  ) {
    return this.lookups.update(list, valueId, body);
  }

  @Delete(':list/:id')
  @RequirePermission('settings.manage')
  remove(@Param('list') list: string, @Param('id', { schema: id }) valueId: string) {
    return this.lookups.remove(list, valueId);
  }
}
```

`src/settings/settings.module.ts`:

```ts
import { Module } from '@nestjs/common';
import { LookupsController } from './lookups.controller.js';
import { LookupsService } from './lookups.service.js';

@Module({ controllers: [LookupsController], providers: [LookupsService] })
export class SettingsModule {}
```

Add `SettingsModule` to `imports` in `src/app.module.ts`, after `UsersModule`.

- [ ] **Step 6: Seed.** In `src/seed.ts`, import `seedLookups` from `./settings/lookup-lists.js`. In `main()`, right after the "Built-in roles synced" log, add:

```ts
  console.log(`Dropdown values added: ${await seedLookups(prisma)}`);
```

In `test/harness.ts` `startApp()`, after the roles loop, add:

```ts
  const { seedLookups } = await import('../src/settings/lookup-lists.js');
  await seedLookups(prisma.base);
```

Spec §2.2 seed sentence: replace "inserts missing values and never overwrites an admin's edits" with "fills each list only while it is empty, so re-running it never undoes an admin's renames or deletions".

- [ ] **Step 7: e2e `test/phase2.e2e-spec.ts`.**

```ts
/** Phase 2 e2e: settings, dropdown lists, profile, login history, devices. TEST_DATABASE_URL is reset. */
import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { anon, as, createUser, errorOf, lastAudit, login, startApp, TEST_DB } from './harness.js';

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
      expect(res.body.data).toContainEqual(expect.objectContaining({ code: 'IN', name: 'India', isActive: true }));
    });

    it('create, case-insensitive duplicate, deactivate, ?all=true; changes are logged', async () => {
      const created = await as(adminCookie).post('/lookups/source', { name: 'Trade fair' }).expect(201);
      const id = created.body.data.id;
      expect(errorOf(await as(adminCookie).post('/lookups/source', { name: 'trade FAIR' }).expect(409))).toBe('ALREADY_EXISTS');
      await as(adminCookie).patch(`/lookups/source/${id}`, { isActive: false }).expect(200);
      const names = (res: any) => res.body.data.map((v: { name: string }) => v.name);
      expect(names(await as(adminCookie).get('/lookups/source').expect(200))).not.toContain('Trade fair');
      expect(names(await as(adminCookie).get('/lookups/source?all=true').expect(200))).toContain('Trade fair');
      expect(await lastAudit({ entity: 'lookup_values', entityId: id, action: 'UPDATE' })).toMatchObject({
        actorId: adminId,
        after: { is_active: false },
      });
    });

    it('an id from another list and an unknown list are 404 LOOKUP_NOT_FOUND', async () => {
      const grade = (await as(adminCookie).get('/lookups/grade').expect(200)).body.data[0];
      expect(errorOf(await as(adminCookie).patch(`/lookups/type/${grade.id}`, { name: 'X' }).expect(404))).toBe('LOOKUP_NOT_FOUND');
      expect(errorOf(await as(adminCookie).get('/lookups/colour').expect(404))).toBe('LOOKUP_NOT_FOUND');
    });

    it('a salesperson reads lists but cannot change them or see inactive values', async () => {
      await as(salesCookie).post('/lookups/grade', { name: 'D' }).expect(403);
      await as(salesCookie).get('/lookups/grade?all=true').expect(403);
      await anon().get('/lookups/grade').expect(401);
    });
  });
});
```

- [ ] **Step 8: Verify and commit.** Run `npx tsc --noEmit && npm run lint && npx vitest run`, then the e2e suite. Expected: all pass (40 + 4).

```bash
git add src/settings src/rbac/permission.policy.ts src/app.module.ts src/seed.ts test docs/specs
git commit -m "feat(server): dropdown lists - generic /lookups/:list, ISO countries, seeded starter values"
```

---

### Task 4: Company settings (`/settings`)

**Files:**
- Create: `src/settings/company-settings.service.ts`, `src/settings/company-settings.service.spec.ts`, `src/settings/settings.controller.ts`
- Modify: `src/settings/settings.module.ts`, `test/phase2.e2e-spec.ts`

**Interfaces:**
- Consumes: `ISO_COUNTRY_CODES` (Task 3), `prisma.db.companySettings` (Task 2).
- Produces: `companySettingsSchema`, `CompanySettingsService.{get, branding, update}`.

- [ ] **Step 1: Failing unit test** `src/settings/company-settings.service.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { companySettingsSchema } from './company-settings.service.js';

const fields = (input: object) => {
  const r = companySettingsSchema.safeParse(input);
  return r.success ? [] : r.error.issues.map((i) => i.path.join('.')).sort();
};

describe('companySettingsSchema', () => {
  it('accepts valid values; normalizes the country code; empty text becomes null', () => {
    const r = companySettingsSchema.parse({ timezone: 'Asia/Kolkata', countryCode: 'in', website: 'http://topcity.test', city: '' });
    expect(r).toEqual({ timezone: 'Asia/Kolkata', countryCode: 'IN', website: 'http://topcity.test', city: null });
  });

  it('rejects bad timezone, country, email, website and non-https logo', () => {
    expect(fields({ timezone: 'Mars/Base', countryCode: 'XX', email: 'nope', website: 'ftp://x.test', logoUrl: 'http://x.test/l.png' })).toEqual([
      'countryCode',
      'email',
      'logoUrl',
      'timezone',
      'website',
    ]);
  });

  it('rejects an empty CRM name', () => {
    expect(fields({ crmName: '  ' })).toEqual(['crmName']);
  });
});
```

Run `npx vitest run src/settings`. Expected: FAIL.

- [ ] **Step 2: `src/settings/company-settings.service.ts`.**

```ts
import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { PrismaService } from '../prisma/prisma.service.js';
import { ISO_COUNTRY_CODES } from './lookup-lists.js';

/** Optional free text: trimmed, `''` clears it (null). */
const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((s) => s || null)
    .nullable()
    .optional();

/** Any IANA zone Intl accepts, aliases included (Intl's list has Asia/Calcutta, not Asia/Kolkata). */
const isTimeZone = (tz: string) => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};

export const companySettingsSchema = z.object({
  crmName: z.string().trim().min(1).max(100).optional(),
  logoUrl: z.url({ protocol: /^https$/ }).max(2048).nullable().optional(),
  legalName: text(200),
  address: text(255),
  city: text(100),
  state: text(100),
  postalCode: text(20),
  countryCode: z
    .string()
    .trim()
    .toUpperCase()
    .refine((c) => ISO_COUNTRY_CODES.includes(c), 'Unknown country code')
    .nullable()
    .optional(),
  phone: text(30),
  email: z.email().max(254).nullable().optional(),
  website: z.url({ protocol: /^https?$/ }).max(2048).nullable().optional(),
  timezone: z.string().refine(isTimeZone, 'Unknown timezone').optional(),
});

const omit = { id: true, createdAt: true } as const;

@Injectable()
export class CompanySettingsService {
  constructor(private readonly prisma: PrismaService) {}

  get() {
    return this.prisma.base.companySettings.findUniqueOrThrow({ where: { id: 1 }, omit });
  }

  /** What the login page shows. */
  branding() {
    return this.prisma.base.companySettings.findUniqueOrThrow({ where: { id: 1 }, select: { crmName: true, logoUrl: true } });
  }

  /** Audited by the trigger with the changed fields and the actor. */
  update(input: z.infer<typeof companySettingsSchema>) {
    return this.prisma.db.companySettings.update({ where: { id: 1 }, data: input, omit });
  }
}
```

Run `npx vitest run src/settings`. Expected: PASS.

- [ ] **Step 3: `src/settings/settings.controller.ts`.**

```ts
import { Body, Controller, Get, Patch } from '@nestjs/common';
import { Public } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { ApiCookieAuth } from '@nestjs/swagger';
import { z } from 'zod';
import { RequirePermission } from '../rbac/permission.policy.js';
import { CompanySettingsService, companySettingsSchema } from './company-settings.service.js';

@Controller('settings')
export class SettingsController {
  constructor(private readonly settings: CompanySettingsService) {}

  /** Public: the login page shows the CRM name and logo. */
  @Public()
  @Get('branding')
  branding() {
    return this.settings.branding();
  }

  @ApiCookieAuth()
  @Get()
  @Can.Anyone()
  get() {
    return this.settings.get();
  }

  @ApiCookieAuth()
  @Patch()
  @RequirePermission('settings.manage')
  update(@Body({ schema: companySettingsSchema }) body: z.infer<typeof companySettingsSchema>) {
    return this.settings.update(body);
  }
}
```

In `settings.module.ts`, add `SettingsController` to `controllers` and `CompanySettingsService` to `providers`.

- [ ] **Step 4: e2e.** Add inside `describe('Phase 2 (e2e)')` in `test/phase2.e2e-spec.ts`:

```ts
  describe('company settings', () => {
    it('branding is public; full settings need sign-in; changes need settings.manage and are logged', async () => {
      expect((await anon().get('/settings/branding').expect(200)).body.data).toEqual({ crmName: 'TopCity Light CRM', logoUrl: null });
      await anon().get('/settings').expect(401);
      expect((await as(salesCookie).get('/settings').expect(200)).body.data).toMatchObject({ timezone: 'Asia/Kolkata' });
      await as(salesCookie).patch('/settings', { crmName: 'Nope' }).expect(403);

      const res = await as(adminCookie).patch('/settings', { crmName: 'TopCity CRM', timezone: 'Asia/Dubai', countryCode: 'ae' }).expect(200);
      expect(res.body.data).toMatchObject({ crmName: 'TopCity CRM', timezone: 'Asia/Dubai', countryCode: 'AE' });
      expect(await lastAudit({ entity: 'company_settings', action: 'UPDATE' })).toMatchObject({
        actorId: adminId,
        after: { crm_name: 'TopCity CRM', timezone: 'Asia/Dubai', country_code: 'AE' },
      });
    });

    it('rejects bad values with per-field details', async () => {
      const res = await as(adminCookie).patch('/settings', { timezone: 'Mars/Base', logoUrl: 'http://x.test/l.png', countryCode: 'XX' }).expect(400);
      expect(errorOf(res)).toBe('VALIDATION_ERROR');
      expect(res.body.details.map((d: { field: string }) => d.field).sort()).toEqual(['countryCode', 'logoUrl', 'timezone']);
    });
  });
```

- [ ] **Step 5: Verify and commit.** Run `npx tsc --noEmit && npm run lint && npx vitest run` and the e2e suite.

```bash
git add src/settings test/phase2.e2e-spec.ts
git commit -m "feat(server): company settings - public branding, validated PATCH, audited"
```

---

### Task 5: User-agent parser

**Files:**
- Create: `src/account/user-agent.ts`, `src/account/user-agent.spec.ts`
- Modify: `docs/specs/2026-12-18-phase-2-settings-account-design.md` (§4.2 OS labels)

**Interfaces:**
- Produces:
  - `parseUserAgent(ua: string | null | undefined): DeviceInfo`
  - `DeviceInfo = { browser: string | null; os: string | null; deviceType: DeviceType }`
  - `DeviceType = 'desktop' | 'mobile' | 'tablet' | 'bot' | 'unknown'`

- [ ] **Step 1: Failing test** `src/account/user-agent.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { parseUserAgent } from './user-agent.js';

const CASES: [string, string | null, string | null, string][] = [
  ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36', 'Chrome 131', 'Windows', 'desktop'],
  ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0', 'Edge 131', 'Windows', 'desktop'],
  ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 OPR/116.0.0.0', 'Opera 116', 'Windows', 'desktop'],
  ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15', 'Safari 18', 'macOS', 'desktop'],
  ['Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0', 'Firefox 133', 'Linux', 'desktop'],
  ['Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36', 'Chrome 131', 'ChromeOS', 'desktop'],
  ['Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1', 'Safari 17', 'iOS 17', 'mobile'],
  ['Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1', 'Chrome 131', 'iPadOS 17', 'tablet'],
  ['Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/25.0 Chrome/121.0.0.0 Mobile Safari/537.36', 'Samsung Internet 25', 'Android 14', 'mobile'],
  ['Mozilla/5.0 (Linux; Android 13; SM-X700) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36', 'Chrome 131', 'Android 13', 'tablet'],
  ['Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)', null, null, 'bot'],
  ['', null, null, 'unknown'],
];

describe('parseUserAgent', () => {
  it.each(CASES)('%s', (ua, browser, os, deviceType) => {
    expect(parseUserAgent(ua)).toEqual({ browser, os, deviceType });
  });

  it('handles a missing header', () => {
    expect(parseUserAgent(undefined)).toEqual({ browser: null, os: null, deviceType: 'unknown' });
  });
});
```

Run `npx vitest run src/account`. Expected: FAIL.

- [ ] **Step 2: `src/account/user-agent.ts`.**

```ts
export type DeviceType = 'desktop' | 'mobile' | 'tablet' | 'bot' | 'unknown';
export interface DeviceInfo {
  browser: string | null;
  os: string | null;
  deviceType: DeviceType;
}

// Order matters: Edge, Opera and Samsung Internet also say "Chrome"; Chrome also says "Safari".
const BROWSERS: [RegExp, string][] = [
  [/Edg(?:e|A|iOS)?\/(\d+)/, 'Edge'],
  [/OPR\/(\d+)/, 'Opera'],
  [/SamsungBrowser\/(\d+)/, 'Samsung Internet'],
  [/(?:CriOS|Chrome)\/(\d+)/, 'Chrome'],
  [/(?:FxiOS|Firefox)\/(\d+)/, 'Firefox'],
  [/Version\/(\d+).*Safari\//, 'Safari'],
];

// Browsers freeze "Windows NT 10.0" (Windows 10 and 11) and "Mac OS X 10_15_7", so no versions there.
// Order matters: iOS says "like Mac OS X", Android says "Linux".
const SYSTEMS: [RegExp, (m: RegExpMatchArray) => string][] = [
  [/iPad.*? OS (\d+)_/, (m) => `iPadOS ${m[1]}`],
  [/iPhone OS (\d+)_/, (m) => `iOS ${m[1]}`],
  [/Android (\d+)/, (m) => `Android ${m[1]}`],
  [/Windows NT/, () => 'Windows'],
  [/CrOS/, () => 'ChromeOS'],
  [/Mac OS X/, () => 'macOS'],
  [/Linux/, () => 'Linux'],
];

/**
 * "Chrome 131" on "Windows", for login history and device lists. Best effort: the raw
 * user-agent is stored next to it. ponytail: covers the major browsers; use a UA library
 * (or client hints) if exact versions or rare browsers ever matter.
 */
export function parseUserAgent(ua: string | null | undefined): DeviceInfo {
  if (!ua) return { browser: null, os: null, deviceType: 'unknown' };
  let browser: string | null = null;
  for (const [re, name] of BROWSERS) {
    const m = ua.match(re);
    if (m) {
      browser = `${name} ${m[1]}`;
      break;
    }
  }
  let os: string | null = null;
  for (const [re, label] of SYSTEMS) {
    const m = ua.match(re);
    if (m) {
      os = label(m);
      break;
    }
  }
  return { browser, os, deviceType: deviceTypeOf(ua, os) };
}

function deviceTypeOf(ua: string, os: string | null): DeviceType {
  if (/bot|crawl|spider|slurp|curl|wget|python-requests|httpclient/i.test(ua)) return 'bot';
  if (/iPad|Tablet/i.test(ua) || (/Android/.test(ua) && !/Mobile/.test(ua))) return 'tablet';
  if (/Mobi|iPhone/.test(ua)) return 'mobile';
  return os ? 'desktop' : 'unknown';
}
```

Run `npx vitest run src/account`. Expected: PASS (13 cases).

- [ ] **Step 3: Spec wording.** In spec §4.2, replace "**OSes:** Windows 10/11, macOS, iOS, iPadOS, Android, Linux, ChromeOS." with "**OSes:** Windows, macOS, iOS, iPadOS, Android, Linux, ChromeOS. Windows and macOS have no version: browsers freeze it in the user-agent." Also in spec §5, replace "Chrome on Windows 11" with "Chrome on Windows".

- [ ] **Step 4: Commit.**

```bash
git add src/account/user-agent.ts src/account/user-agent.spec.ts docs/specs
git commit -m "feat(server): user-agent parser for login history and devices"
```

---

### Task 6: `GeoIpService` (api.country.is)

**Files:**
- Create: `src/account/geoip.service.ts`, `src/account/geoip.service.spec.ts`, `src/account/location.ts`

**Interfaces:**
- Consumes: `prisma.base.ipLocation` (Task 2), `Env.GEOIP_ENABLED` (Task 1), `countryName` (Task 3).
- Produces:
  - `GeoIpService.locate(ip): Promise<GeoResult>` (never throws)
  - `GeoIpService.fetchFromApi(ip): Promise<GeoResult | null>` (e2e stubs this)
  - `GeoResult = { status: 'RESOLVED' | 'UNKNOWN'; countryCode; region; city }`, `UNKNOWN_LOCATION`
  - `normalizeIp(ip): string | null`, `isPublicIp(ip): boolean`
  - `locationView(r): LocationView`, `LocationView = { status, countryCode, country, region, city }`

- [ ] **Step 1: Failing test** `src/account/geoip.service.spec.ts`:

```ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GeoIpService, isPublicIp, normalizeIp } from './geoip.service.js';

const fresh = { ip: '8.8.8.8', status: 'RESOLVED', countryCode: 'US', region: 'CA', city: 'Mountain View', fetchedAt: new Date() };

function setup({ enabled = true, cached = null as object | null } = {}) {
  const prisma = { base: { ipLocation: { findUnique: vi.fn().mockResolvedValue(cached), upsert: vi.fn().mockResolvedValue({}) } } };
  const config = { get: vi.fn().mockReturnValue(enabled) };
  return { prisma, svc: new GeoIpService(prisma as any, config as any) };
}
const fetchMock = vi.fn();

describe('normalizeIp / isPublicIp', () => {
  it('unwraps IPv4-mapped IPv6 and rejects junk', () => {
    expect(normalizeIp('::ffff:8.8.8.8')).toBe('8.8.8.8');
    expect(normalizeIp('2001:4860:4860::8888')).toBe('2001:4860:4860::8888');
    expect(normalizeIp('not-an-ip')).toBeNull();
  });

  it.each(['127.0.0.1', '10.1.2.3', '172.16.5.4', '192.168.0.5', '100.64.0.1', '169.254.1.1', '::1', 'fe80::1', 'fd00::1'])(
    'private: %s',
    (ip) => expect(isPublicIp(ip)).toBe(false),
  );

  it.each(['8.8.8.8', '1.1.1.1', '2001:4860:4860::8888'])('public: %s', (ip) => expect(isPublicIp(ip)).toBe(true));
});

describe('GeoIpService.locate', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('private, missing and IPv4-mapped loopback IPs: UNKNOWN without a call', async () => {
    const { svc } = setup();
    for (const ip of ['192.168.1.10', '::ffff:127.0.0.1', null, undefined]) expect((await svc.locate(ip)).status).toBe('UNKNOWN');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('disabled: UNKNOWN without a call', async () => {
    const { svc } = setup({ enabled: false });
    expect((await svc.locate('8.8.8.8')).status).toBe('UNKNOWN');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('a fresh cache entry is used without a call', async () => {
    const { svc } = setup({ cached: fresh });
    expect(await svc.locate('8.8.8.8')).toEqual({ status: 'RESOLVED', countryCode: 'US', region: 'CA', city: 'Mountain View' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('200: resolved and cached; asks for city and subdivision', async () => {
    const { svc, prisma } = setup({ cached: { ...fresh, fetchedAt: new Date(Date.now() - 25 * 3600_000) } });
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ ip: '8.8.8.8', country: 'US', subdivision: 'CA', city: 'Mountain View' })));
    expect(await svc.locate('8.8.8.8')).toEqual({ status: 'RESOLVED', countryCode: 'US', region: 'CA', city: 'Mountain View' });
    expect(fetchMock.mock.calls[0]![0]).toBe('https://api.country.is/8.8.8.8?fields=city,subdivision');
    expect(prisma.base.ipLocation.upsert).toHaveBeenCalledWith(expect.objectContaining({ where: { ip: '8.8.8.8' } }));
  });

  it('404: UNKNOWN and cached', async () => {
    const { svc, prisma } = setup();
    fetchMock.mockResolvedValue(new Response('{"error":{"code":404}}', { status: 404 }));
    expect((await svc.locate('8.8.8.8')).status).toBe('UNKNOWN');
    expect(prisma.base.ipLocation.upsert).toHaveBeenCalledWith(expect.objectContaining({ create: expect.objectContaining({ status: 'UNKNOWN' }) }));
  });

  it('timeout or 5xx: UNKNOWN and NOT cached', async () => {
    const { svc, prisma } = setup();
    fetchMock.mockRejectedValueOnce(new DOMException('The operation timed out.', 'TimeoutError'));
    fetchMock.mockResolvedValueOnce(new Response('oops', { status: 503 }));
    expect((await svc.locate('8.8.8.8')).status).toBe('UNKNOWN');
    expect((await svc.locate('8.8.8.8')).status).toBe('UNKNOWN');
    expect(prisma.base.ipLocation.upsert).not.toHaveBeenCalled();
  });

  it('a database error is swallowed: UNKNOWN', async () => {
    const { svc, prisma } = setup();
    prisma.base.ipLocation.findUnique.mockRejectedValue(new Error('db down'));
    expect((await svc.locate('8.8.8.8')).status).toBe('UNKNOWN');
  });
});
```

Run `npx vitest run src/account`. Expected: FAIL.

- [ ] **Step 2: `src/account/geoip.service.ts`.**

```ts
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { BlockList, isIP } from 'node:net';
import type { Env } from '../config/env.js';
import { PrismaService } from '../prisma/prisma.service.js';

export const GEOIP_URL = 'https://api.country.is';
const CACHE_MS = 24 * 3600_000;
const TIMEOUT_MS = 3_000;

export interface GeoResult {
  status: 'RESOLVED' | 'UNKNOWN';
  countryCode: string | null;
  region: string | null;
  city: string | null;
}
export const UNKNOWN_LOCATION: GeoResult = { status: 'UNKNOWN', countryCode: null, region: null, city: null };

const notPublic = new BlockList();
for (const [net, bits] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3],
] as const) notPublic.addSubnet(net, bits, 'ipv4');
for (const [net, bits] of [['::', 127], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]] as const) notPublic.addSubnet(net, bits, 'ipv6');

/** A valid IP, with IPv4-mapped IPv6 (`::ffff:1.2.3.4`, as Node reports IPv4 clients) unwrapped; else null. */
export function normalizeIp(ip: string): string | null {
  const v4 = ip.startsWith('::ffff:') ? ip.slice(7) : null;
  if (v4 && isIP(v4) === 4) return v4;
  return isIP(ip) ? ip : null;
}

export function isPublicIp(ip: string): boolean {
  const v = isIP(ip);
  return v !== 0 && !notPublic.check(ip, v === 4 ? 'ipv4' : 'ipv6');
}

/**
 * IP → country/region/city via api.country.is, cached 24 h in ip_locations. Never throws: a
 * failure is a warning and an UNKNOWN location. Sends the user's IP to that third-party service
 * (accepted in the Phase 2 spec).
 */
@Injectable()
export class GeoIpService {
  private readonly logger = new Logger(GeoIpService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  async locate(rawIp: string | null | undefined): Promise<GeoResult> {
    try {
      const ip = rawIp ? normalizeIp(rawIp) : null;
      if (!ip || !isPublicIp(ip) || !this.config.get('GEOIP_ENABLED', { infer: true })) return UNKNOWN_LOCATION;

      const cached = await this.prisma.base.ipLocation.findUnique({ where: { ip } });
      if (cached && cached.fetchedAt.getTime() > Date.now() - CACHE_MS) {
        return { status: cached.status === 'RESOLVED' ? 'RESOLVED' : 'UNKNOWN', countryCode: cached.countryCode, region: cached.region, city: cached.city };
      }
      const found = await this.fetchFromApi(ip);
      if (!found) return UNKNOWN_LOCATION;
      const row = { ...found, fetchedAt: new Date() };
      await this.prisma.base.ipLocation.upsert({ where: { ip }, create: { ip, ...row }, update: row });
      return found;
    } catch (err) {
      this.logger.warn(`IP location lookup failed: ${(err as Error).message}`);
      return UNKNOWN_LOCATION;
    }
  }

  /** The answer to cache (found, or 404 = UNKNOWN), or null when the service couldn't answer. */
  async fetchFromApi(ip: string): Promise<GeoResult | null> {
    let res: Response;
    try {
      res = await fetch(`${GEOIP_URL}/${encodeURIComponent(ip)}?fields=city,subdivision`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch (err) {
      this.logger.warn(`api.country.is unreachable (${(err as Error).name})`);
      return null;
    }
    if (res.status === 404) return UNKNOWN_LOCATION;
    if (!res.ok) {
      this.logger.warn(`api.country.is answered ${res.status}`);
      return null;
    }
    const body = (await res.json()) as { country?: string | null; subdivision?: string | null; city?: string | null };
    return { status: 'RESOLVED', countryCode: body.country ?? null, region: body.subdivision ?? null, city: body.city ?? null };
  }
}
```

`src/account/location.ts`:

```ts
import { countryName } from '../settings/lookup-lists.js';

export interface LocationView {
  status: 'PENDING' | 'RESOLVED' | 'UNKNOWN';
  countryCode: string | null;
  country: string | null;
  region: string | null;
  city: string | null;
}

/** The `location` object every API response uses. */
export function locationView(r: { status: LocationView['status']; countryCode: string | null; region: string | null; city: string | null } | null): LocationView {
  if (!r) return { status: 'UNKNOWN', countryCode: null, country: null, region: null, city: null };
  return { status: r.status, countryCode: r.countryCode, country: r.countryCode ? countryName(r.countryCode) : null, region: r.region, city: r.city };
}
```

Run `npx vitest run src/account`. Expected: PASS.

- [ ] **Step 3: Commit.**

```bash
git add src/account/geoip.service.ts src/account/geoip.service.spec.ts src/account/location.ts
git commit -m "feat(server): GeoIpService - api.country.is lookups with private-IP skip, 24h cache, 3s timeout"
```

---

### Task 7: Login history (recording, location fill-in, retention)

**Files:**
- Create: `src/account/login-history.service.ts`, `src/account/login-history.listener.ts`, `src/account/login-history.listener.spec.ts`, `src/account/login-history.job.ts`, `src/account/account.module.ts`
- Modify: `src/auth/auth.controller.ts`, `src/auth/auth.module.ts`, `src/app.module.ts`, `test/harness.ts`, `test/phase2.e2e-spec.ts`

**Interfaces:**
- Consumes: `GeoIpService`, `normalizeIp`, `locationView` (Task 6); `parseUserAgent` (Task 5); `RequestContext` (Phase 1).
- Produces:
  - `LoginHistoryService.record(r: LoginRecord): Promise<void>`
  - `LoginHistoryService.recordFailedPassword(email): Promise<void>`
  - `LoginHistoryService.list(userId, { cursor?, limit }): Promise<Page<LoginView>>`
  - `LoginHistoryService.lastLogin(userId): Promise<LoginView | null>`
  - `loginListQuerySchema`, `LoginHistoryJob.run()`, `AccountModule` (exports `LoginHistoryService`)
  - harness exports `FAKE_LOCATION` and `waitForLocation(userId)`

- [ ] **Step 1: Failing unit test** `src/account/login-history.listener.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { toLoginRecord } from './login-history.listener.js';

describe('toLoginRecord', () => {
  it('maps sign-in, 2FA results, and ignores the rest', () => {
    expect(toLoginRecord({ type: 'sign-in', userId: 'u', method: 'password', mfa: 'pending' } as any)).toEqual({
      userId: 'u', success: true, method: 'password', mfaPending: true,
    });
    expect(toLoginRecord({ type: 'sign-in', userId: 'u' } as any)).toEqual({ userId: 'u', success: true, method: 'unknown', mfaPending: false });
    expect(toLoginRecord({ type: 'mfa-verified', userId: 'u', method: 'totp' } as any)).toEqual({ userId: 'u', success: true, method: 'totp' });
    expect(toLoginRecord({ type: 'mfa-failed', userId: 'u', method: 'totp', failures: 5, locked: true } as any)).toEqual({
      userId: 'u', success: false, method: 'totp', failureReason: 'mfa_locked',
    });
    expect(toLoginRecord({ type: 'mfa-failed', userId: 'u', method: 'recovery-code', failures: 1, locked: false } as any)?.failureReason).toBe('mfa_failed');
    expect(toLoginRecord({ type: 'sign-out', userId: 'u' } as any)).toBeNull();
  });
});
```

Run `npx vitest run src/account`. Expected: FAIL.

- [ ] **Step 2: `src/account/login-history.service.ts`.**

```ts
import { Injectable, Logger } from '@nestjs/common';
import { z } from 'zod';
import { Page } from '../common/api-response.js';
import { RequestContext } from '../common/request-context.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { GeoIpService, normalizeIp } from './geoip.service.js';
import { locationView } from './location.js';
import { parseUserAgent } from './user-agent.js';

export interface LoginRecord {
  userId: string;
  success: boolean;
  /** password, invite, oidc:google, totp, recovery-code */
  method: string;
  mfaPending?: boolean;
  failureReason?: 'wrong_password' | 'disabled' | 'mfa_failed' | 'mfa_locked';
}

export const loginListQuerySchema = z.object({
  cursor: z.string().regex(/^\d{1,19}$/).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

const select = {
  id: true, at: true, success: true, method: true, mfaPending: true, failureReason: true, ip: true,
  browser: true, os: true, deviceType: true, locationStatus: true, countryCode: true, region: true, city: true,
} as const;
type Row = { id: bigint; locationStatus: 'PENDING' | 'RESOLVED' | 'UNKNOWN'; countryCode: string | null; region: string | null; city: string | null } & Record<string, unknown>;

const view = ({ id, locationStatus, countryCode, region, city, ...rest }: Row) => ({
  id: String(id),
  ...rest,
  location: locationView({ status: locationStatus, countryCode, region, city }),
});
export type LoginView = ReturnType<typeof view>;

@Injectable()
export class LoginHistoryService {
  private readonly logger = new Logger(LoginHistoryService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly geo: GeoIpService,
  ) {}

  /** Writes the row with this request's IP and device; the location follows in the background. Never throws. */
  async record(r: LoginRecord): Promise<void> {
    try {
      const meta = RequestContext.get();
      const ip = meta?.ip ? normalizeIp(meta.ip) : null;
      const row = await this.prisma.base.loginEvent.create({
        data: { ...r, mfaPending: r.mfaPending ?? false, ip, userAgent: meta?.userAgent ?? null, ...parseUserAgent(meta?.userAgent) },
        select: { id: true },
      });
      void this.fillLocation(row.id, ip);
    } catch (err) {
      this.logger.error(`login history write failed for user ${r.userId}`, err);
    }
  }

  /** Wrong password or disabled account: recorded on that account; unknown emails are not recorded. */
  async recordFailedPassword(email: string): Promise<void> {
    try {
      const user = await this.prisma.base.user.findUnique({ where: { email }, select: { id: true, status: true } });
      if (!user) return;
      await this.record({ userId: user.id, success: false, method: 'password', failureReason: user.status === 'DISABLED' ? 'disabled' : 'wrong_password' });
    } catch (err) {
      this.logger.error('login history write failed for a failed sign-in', err);
    }
  }

  /** Newest first, cursor = the last id of the previous page. */
  async list(userId: string, q: z.infer<typeof loginListQuerySchema>) {
    const rows = await this.prisma.base.loginEvent.findMany({
      where: { userId, ...(q.cursor ? { id: { lt: BigInt(q.cursor) } } : {}) },
      orderBy: { id: 'desc' },
      take: q.limit + 1,
      select,
    });
    const items = rows.slice(0, q.limit).map((r) => view(r as Row));
    return new Page(items, rows.length > q.limit ? items.at(-1)!.id : null);
  }

  /** The previous completed sign-in: the second-newest successful, non-pending row (the newest is this one). */
  async lastLogin(userId: string) {
    const rows = await this.prisma.base.loginEvent.findMany({
      where: { userId, success: true, mfaPending: false },
      orderBy: { id: 'desc' },
      take: 2,
      select,
    });
    return rows[1] ? view(rows[1] as Row) : null;
  }

  private async fillLocation(id: bigint, ip: string | null) {
    const loc = await this.geo.locate(ip);
    await this.prisma.base.loginEvent
      .update({ where: { id }, data: { locationStatus: loc.status, countryCode: loc.countryCode, region: loc.region, city: loc.city } })
      .catch((err) => this.logger.warn(`login location update failed: ${(err as Error).message}`));
  }
}
```

`recordFailedPassword` reads `users` directly (id and status only, never the hash), so `AccountModule` doesn't depend on `AuthModule`; `AuthModule` imports `AccountModule`, not the reverse.

- [ ] **Step 3: Listener `src/account/login-history.listener.ts`.**

```ts
import { Injectable, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { AuthenticationEvents, type AuthenticationEvent } from '@nestjs/authentication';
import type { Subscription } from 'rxjs';
import { LoginHistoryService, type LoginRecord } from './login-history.service.js';

/** Sign-in steps the auth library reports; wrong passwords are recorded by AuthController. */
export function toLoginRecord(e: AuthenticationEvent): LoginRecord | null {
  switch (e.type) {
    case 'sign-in':
      return { userId: e.userId, success: true, method: e.method ?? 'unknown', mfaPending: e.mfa === 'pending' };
    case 'mfa-verified':
      return { userId: e.userId, success: true, method: e.method };
    case 'mfa-failed':
      return { userId: e.userId, success: false, method: e.method, failureReason: e.locked ? 'mfa_locked' : 'mfa_failed' };
    default:
      return null;
  }
}

@Injectable()
export class LoginHistoryListener implements OnModuleInit, OnModuleDestroy {
  private subscription?: Subscription;

  constructor(
    private readonly events: AuthenticationEvents,
    private readonly history: LoginHistoryService,
  ) {}

  onModuleInit() {
    // Runs inside the request (RequestContext has its IP and user-agent); record() never throws.
    this.subscription = this.events.events$.subscribe((e) => {
      const r = toLoginRecord(e);
      if (r) void this.history.record(r);
    });
  }

  onModuleDestroy() {
    this.subscription?.unsubscribe();
  }
}
```

- [ ] **Step 4: Job `src/account/login-history.job.ts`.**

```ts
import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service.js';

/** Daily: 12-month retention, stuck PENDING locations, stale IP cache. */
@Injectable()
export class LoginHistoryJob {
  private readonly logger = new Logger(LoginHistoryJob.name);

  constructor(private readonly prisma: PrismaService) {}

  @Cron('0 3 * * *')
  async run() {
    try {
      await this.prisma.base.$executeRaw`DELETE FROM login_events WHERE at < now() - interval '12 months'`;
      await this.prisma.base.$executeRaw`
        UPDATE login_events SET location_status = 'UNKNOWN'::"LocationStatus"
        WHERE location_status = 'PENDING'::"LocationStatus" AND at < now() - interval '1 hour'`;
      await this.prisma.base.$executeRaw`DELETE FROM ip_locations WHERE fetched_at < now() - interval '7 days'`;
    } catch (err) {
      this.logger.error('login history maintenance failed', err);
    }
  }
}
```

- [ ] **Step 5: Module + wiring.** `src/account/account.module.ts`:

```ts
import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { GeoIpService } from './geoip.service.js';
import { LoginHistoryJob } from './login-history.job.js';
import { LoginHistoryListener } from './login-history.listener.js';
import { LoginHistoryService } from './login-history.service.js';

@Module({
  imports: [AuditModule],
  providers: [GeoIpService, LoginHistoryService, LoginHistoryListener, LoginHistoryJob],
  exports: [LoginHistoryService],
})
export class AccountModule {}
```

- In `src/auth/auth.module.ts`, add `AccountModule` to `imports`.
- In `src/app.module.ts`, add `AccountModule` to `imports`.
- In `src/auth/auth.controller.ts`:
  - inject `private readonly loginHistory: LoginHistoryService` (import from `../account/login-history.service.js`);
  - in `login()`, inside `if (!user) {`, after the `audit.log` line, add:

```ts
      await this.loginHistory.recordFailedPassword(body.email);
```

- [ ] **Step 6: Harness fake location.** In `test/harness.ts`:
  1. Add `import { vi } from 'vitest';` to the vitest import.
  2. Add to the `Object.assign(process.env, …)` block: `GEOIP_ENABLED: 'true',`.
  3. Before `Test.createTestingModule`, add:

```ts
  const { GeoIpService } = await import('../src/account/geoip.service.js');
  // Never call api.country.is from tests: every public IP "is" in Surat, Gujarat.
  vi.spyOn(GeoIpService.prototype, 'fetchFromApi').mockResolvedValue(FAKE_LOCATION);
```

and export:

```ts
export const FAKE_LOCATION = { status: 'RESOLVED' as const, countryCode: 'IN', region: 'GJ', city: 'Surat' };
/** A public IP for X-Forwarded-For (trust proxy is 1 hop), so the location lookup runs. */
export const PUBLIC_IP = { 'X-Forwarded-For': '8.8.8.8' };

/** The newest login_events row of a user once its location is filled in. */
export async function waitForLocation(userId: string) {
  return vi.waitFor(
    async () => {
      const row = await prisma.base.loginEvent.findFirst({ where: { userId }, orderBy: { id: 'desc' } });
      expect(row?.locationStatus).not.toBe('PENDING');
      return row;
    },
    { timeout: 20_000, interval: 250 },
  );
}
```

- [ ] **Step 7: e2e.** In `test/phase2.e2e-spec.ts`, extend the harness import with `PUBLIC_IP` and `waitForLocation`, and add:

```ts
const CHROME_WIN = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
```

(at module level, below the imports), and inside the outer describe:

```ts
  describe('login history', () => {
    let samId: string;
    beforeAll(async () => {
      samId = await createUser('sam@topcity.test', roles.Salesperson!.id, 'sam-password');
    });

    it('a password login is recorded with device and location', async () => {
      await login('sam@topcity.test', 'sam-password', { ...PUBLIC_IP, 'User-Agent': CHROME_WIN });
      expect(await waitForLocation(samId)).toMatchObject({
        success: true, method: 'password', mfaPending: false, ip: '8.8.8.8',
        browser: 'Chrome 131', os: 'Windows', deviceType: 'desktop',
        locationStatus: 'RESOLVED', countryCode: 'IN', region: 'GJ', city: 'Surat',
      });
    });

    it('a local IP gets UNKNOWN without a lookup', async () => {
      await login('sam@topcity.test', 'sam-password', { 'User-Agent': IPHONE });
      expect(await waitForLocation(samId)).toMatchObject({ locationStatus: 'UNKNOWN', os: 'iOS 17', deviceType: 'mobile' });
    });

    it('a wrong password on a real account is recorded; an unknown email is not', async () => {
      const before = await prisma.base.loginEvent.count();
      await anon().post('/auth/login', { email: 'sam@topcity.test', password: 'nope' }).expect(401);
      await anon().post('/auth/login', { email: 'ghost@topcity.test', password: 'nope' }).expect(401);
      const added = await prisma.base.loginEvent.findMany({ orderBy: { id: 'desc' }, take: (await prisma.base.loginEvent.count()) - before });
      expect(added).toHaveLength(1);
      expect(added[0]).toMatchObject({ userId: samId, success: false, failureReason: 'wrong_password' });
    });

    it('the daily job deletes rows older than 12 months and keeps younger ones', async () => {
      const monthsAgo = (n: number) => new Date(Date.now() - n * 30.5 * 24 * 3600_000);
      const old = await prisma.base.loginEvent.create({ data: { userId: samId, at: monthsAgo(13), success: true, method: 'password', locationStatus: 'UNKNOWN' } });
      const young = await prisma.base.loginEvent.create({ data: { userId: samId, at: monthsAgo(11), success: true, method: 'password', locationStatus: 'UNKNOWN' } });
      const { LoginHistoryJob } = await import('../src/account/login-history.job.js');
      await app.get(LoginHistoryJob).run();
      expect(await prisma.base.loginEvent.findUnique({ where: { id: old.id } })).toBeNull();
      expect(await prisma.base.loginEvent.findUnique({ where: { id: young.id } })).not.toBeNull();
    });
  });
```

- [ ] **Step 8: Verify and commit.** Run `npx tsc --noEmit && npm run lint && npx vitest run`, then the e2e suite. Expected: all pass. The foundation suite also writes login rows, and nothing there asserts against them.

```bash
git add src/account src/auth src/app.module.ts test
git commit -m "feat(server): login history - every sign-in step with device and background IP location, 12-month retention"
```

---

### Task 8: Profile (`GET/PATCH /me`, `POST /me/password`)

**Files:**
- Create: `src/account/profile.service.ts`, `src/account/account.controller.ts`
- Modify:
  - `src/account/account.module.ts`
  - `src/auth/me.controller.ts`, `src/auth/credentials.service.ts`, `src/auth/credentials.service.spec.ts`, `src/auth/schemas.ts`
  - `src/users/users.repository.ts`
  - `test/phase2.e2e-spec.ts`

**Interfaces:**
- Consumes: `LoginHistoryService.lastLogin` (Task 7), `MfaService`, `SessionService`, `AuditService`, `CurrentSession`.
- Produces:
  - `ProfileService.{me(user), update(user, input)}`, `profileUpdateSchema`
  - `CredentialsService.changePassword(userId, current, next, keepSessionId): Promise<number>`
  - `changePasswordSchema`
  - `AccountController` (`@Controller('me')`)

- [ ] **Step 1: Failing unit tests.** In `src/auth/credentials.service.spec.ts`, add a `describe('changePassword')`.

Build the service with mocks:
- `users`: `{ findPasswordHash: vi.fn(), updatePasswordHash: vi.fn(), findCredentials: vi.fn() }`
- `hasher`: `{ verify: vi.fn(), hash: vi.fn().mockResolvedValue('new-hash'), needsRehash: vi.fn() }`
- `sessions`: `{ list: vi.fn().mockResolvedValue([{ id: 'keep' }, { id: 'a' }, { id: 'b' }]), revokeAll: vi.fn() }`
- `audit`: `{ log: vi.fn() }`

Construct it as `new CredentialsService(users as any, hasher as any, sessions as any, audit as any)`.

```ts
describe('changePassword', () => {
  it('PASSWORD_NOT_SET when the account has no password (Google-only)', async () => {
    const { svc, users } = setup();
    users.findPasswordHash.mockResolvedValue(null);
    await expect(svc.changePassword('u', 'x', 'new-password', 'keep')).rejects.toMatchObject({ status: 400, errorCode: 'PASSWORD_NOT_SET' });
  });

  it('INVALID_CURRENT_PASSWORD on a wrong current password; nothing changes', async () => {
    const { svc, users, hasher, sessions } = setup();
    users.findPasswordHash.mockResolvedValue('old-hash');
    hasher.verify.mockResolvedValue(false);
    await expect(svc.changePassword('u', 'wrong', 'new-password', 'keep')).rejects.toMatchObject({ status: 400, errorCode: 'INVALID_CURRENT_PASSWORD' });
    expect(users.updatePasswordHash).not.toHaveBeenCalled();
    expect(sessions.revokeAll).not.toHaveBeenCalled();
  });

  it('stores the new hash, ends every other session, logs it', async () => {
    const { svc, users, hasher, sessions, audit } = setup();
    users.findPasswordHash.mockResolvedValue('old-hash');
    hasher.verify.mockResolvedValue(true);
    expect(await svc.changePassword('u', 'right', 'new-password', 'keep')).toBe(2);
    expect(users.updatePasswordHash).toHaveBeenCalledWith('u', 'new-hash');
    expect(sessions.revokeAll).toHaveBeenCalledWith('u', { except: 'keep' });
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ action: 'user.password_changed', meta: { revokedSessions: 2 } }));
  });
});
```

The existing tests in that file construct `CredentialsService` with two arguments. Update them to the four-argument form, using the same `setup()`.

Run `npx vitest run src/auth`. Expected: FAIL.

- [ ] **Step 2: Credentials + repository.** In `src/users/users.repository.ts`, add:

```ts
  async findPasswordHash(id: string): Promise<string | null> {
    const u = await this.prisma.base.user.findUnique({ where: { id }, select: { passwordHash: true } });
    return u?.passwordHash ?? null;
  }
```

In `src/auth/credentials.service.ts`, inject `private readonly sessions: SessionService` (from `@nestjs/authentication`) and `private readonly audit: AuditService` (from `../audit/audit.service.js`), and add:

```ts
  /** Returns how many other sessions were ended. The caller's session (`keepSessionId`) stays. */
  async changePassword(userId: string, current: string, next: string, keepSessionId: string): Promise<number> {
    const hash = await this.users.findPasswordHash(userId);
    if (!hash) throw new AppError(400, ErrorCode.PASSWORD_NOT_SET, 'This account has no password yet: use "Forgot password" to set one');
    if (!(await this.hasher.verify(current, hash))) throw new AppError(400, ErrorCode.INVALID_CURRENT_PASSWORD, 'Current password is incorrect');
    await this.users.updatePasswordHash(userId, await this.hasher.hash(next));
    const others = (await this.sessions.list(userId)).filter((s) => s.id !== keepSessionId).length;
    await this.sessions.revokeAll(userId, { except: keepSessionId });
    await this.audit.log({ action: 'user.password_changed', entity: 'users', entityId: userId, meta: { revokedSessions: others } });
    return others;
  }
```

with `import { AppError, ErrorCode } from '../common/errors.js';`.

In `src/auth/schemas.ts`, add:

```ts
export const changePasswordSchema = z.object({ currentPassword: z.string().min(1).max(4096), newPassword });
```

Run `npx vitest run src/auth`. Expected: PASS.

- [ ] **Step 3: `POST /me/password` and moving `GET /me` out.** In `src/auth/me.controller.ts`:
  1. **Delete** the `@Get() async me(...)` handler. It moves to `AccountController`.
  2. Inject `private readonly credentials: CredentialsService`.
  3. Add the handler below. Imports: `CurrentSession`, `type SessionRecord` from `@nestjs/authentication`; `UseGuards`; `ThrottlerGuard` from `@nestjs/throttler`; `changePasswordSchema`; `CredentialsService`.

```ts
  /** Rate-limited like sign-in: the current password is being guessed otherwise. */
  @Post('password')
  @HttpCode(200)
  @UseGuards(ThrottlerGuard)
  async changePassword(
    @CurrentUser() user: AuthUser,
    @CurrentSession() session: SessionRecord,
    @Body({ schema: changePasswordSchema }) body: z.infer<typeof changePasswordSchema>,
  ) {
    const signedOutOtherSessions = await this.credentials.changePassword(user.id, body.currentPassword, body.newPassword, session.id);
    return { passwordChanged: true, signedOutOtherSessions };
  }
```

- [ ] **Step 4: `src/account/profile.service.ts`.**

```ts
import { Injectable } from '@nestjs/common';
import { MfaService } from '@nestjs/authentication';
import { z } from 'zod';
import { AuditService } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth-user.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { LoginHistoryService } from './login-history.service.js';

export const profileUpdateSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  phone: z
    .string()
    .trim()
    .regex(/^(\+?[\d\s()-]{3,30})?$/, 'Use digits, spaces, +, - and ()')
    .transform((s) => s || null)
    .nullable()
    .optional(),
  avatarUrl: z.url({ protocol: /^https$/ }).max(2048).nullable().optional(),
});

@Injectable()
export class ProfileService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mfa: MfaService,
    private readonly history: LoginHistoryService,
    private readonly audit: AuditService,
  ) {}

  async me(user: AuthUser) {
    const [row, mfaEnabled, lastLogin] = await Promise.all([
      this.prisma.base.user.findUniqueOrThrow({
        where: { id: user.id },
        select: { name: true, phone: true, avatarUrl: true, department: { select: { id: true, name: true } } },
      }),
      this.mfa.isEnrolled(user.id),
      this.history.lastLogin(user.id),
    ]);
    return {
      id: user.id,
      email: user.email,
      name: row.name,
      phone: row.phone,
      avatarUrl: row.avatarUrl,
      departmentId: user.departmentId,
      department: row.department,
      role: { id: user.role.id, name: user.role.name, dataScope: user.role.dataScope },
      permissions: user.role.permissions,
      mfaEnabled,
      lastLogin,
    };
  }

  /** Name, phone, avatar only: email, role and department are admin changes (PATCH /users/:id). */
  async update(user: AuthUser, input: z.infer<typeof profileUpdateSchema>) {
    await this.prisma.db.user.update({ where: { id: user.id }, data: input });
    await this.audit.log({ action: 'user.profile_updated', entity: 'users', entityId: user.id, meta: { fields: Object.keys(input) } });
    return this.me(user);
  }
}
```

- [ ] **Step 5: `src/account/account.controller.ts`** (profile part; Task 9 adds the sessions routes).

```ts
import { Body, Controller, Get, Patch, Query } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { ApiCookieAuth } from '@nestjs/swagger';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth-user.js';
import { loginListQuerySchema, LoginHistoryService } from './login-history.service.js';
import { profileUpdateSchema, ProfileService } from './profile.service.js';

/** The signed-in user's own account: profile, login history, devices. */
@ApiCookieAuth()
@Controller('me')
@Can.Anyone()
export class AccountController {
  constructor(
    private readonly profile: ProfileService,
    private readonly history: LoginHistoryService,
  ) {}

  @Get()
  me(@CurrentUser() user: AuthUser) {
    return this.profile.me(user);
  }

  @Patch()
  update(@CurrentUser() user: AuthUser, @Body({ schema: profileUpdateSchema }) body: z.infer<typeof profileUpdateSchema>) {
    return this.profile.update(user, body);
  }

  @Get('logins')
  logins(@CurrentUser() user: AuthUser, @Query({ schema: loginListQuerySchema }) query: z.infer<typeof loginListQuerySchema>) {
    return this.history.list(user.id, query);
  }
}
```

In `account.module.ts`, add `controllers: [AccountController]` and `ProfileService` to `providers`.

- [ ] **Step 6: e2e.** In `test/phase2.e2e-spec.ts`, add after `describe('login history')`. It reuses sam: declare `let samId: string` at the outer describe level, and change the login-history `beforeAll` to assign it rather than declare it.

```ts
  describe('profile', () => {
    it('GET /me has the profile and the previous sign-in with its location', async () => {
      const cookie = await login('sam@topcity.test', 'sam-password', PUBLIC_IP);
      const me = (await as(cookie).get('/me').expect(200)).body.data;
      expect(me).toMatchObject({ email: 'sam@topcity.test', phone: null, avatarUrl: null, department: null, role: { name: 'Salesperson' }, mfaEnabled: false });
      expect(me.lastLogin).toMatchObject({ success: true, location: { status: expect.any(String) } });
    });

    it('PATCH /me changes name, phone and avatar only, and is logged', async () => {
      const cookie = await login('sam@topcity.test', 'sam-password');
      const res = await as(cookie).patch('/me', { name: 'Sam S', phone: '+91 98765 43210', avatarUrl: 'https://cdn.topcity.test/sam.png', roleId: roles.Admin!.id }).expect(200);
      expect(res.body.data).toMatchObject({ name: 'Sam S', phone: '+91 98765 43210', avatarUrl: 'https://cdn.topcity.test/sam.png', role: { name: 'Salesperson' } });
      expect(await lastAudit({ action: 'user.profile_updated', actorId: samId })).toBeTruthy();
      expect(errorOf(await as(cookie).patch('/me', { avatarUrl: 'http://insecure.test/a.png' }).expect(400))).toBe('VALIDATION_ERROR');
    });

    it('password change: wrong current is 400; success keeps this device and signs out the others', async () => {
      const here = await login('sam@topcity.test', 'sam-password');
      const elsewhere = await login('sam@topcity.test', 'sam-password');
      const wrong = await as(here).post('/me/password', { currentPassword: 'nope', newPassword: 'sam-password-2' }).expect(400);
      expect(errorOf(wrong)).toBe('INVALID_CURRENT_PASSWORD');

      const ok = await as(here).post('/me/password', { currentPassword: 'sam-password', newPassword: 'sam-password-2' }).expect(200);
      expect(ok.body.data).toMatchObject({ passwordChanged: true });
      expect(ok.body.data.signedOutOtherSessions).toBeGreaterThanOrEqual(1);
      await as(here).get('/me').expect(200);
      await as(elsewhere).get('/me').expect(401);
      await login('sam@topcity.test', 'sam-password-2');
      expect(await lastAudit({ action: 'user.password_changed', entityId: samId })).toBeTruthy();
    });
  });
```

- [ ] **Step 7: Verify and commit.** Run `npx tsc --noEmit && npm run lint && npx vitest run` and the e2e suite. The foundation tests on `GET /me` (role, permissions, `mfaEnabled`) must still pass on the new controller.

```bash
git add src/account src/auth src/users test/phase2.e2e-spec.ts
git commit -m "feat(server): profile - GET/PATCH /me with last sign-in, POST /me/password signs out other devices"
```

---

### Task 9: Devices (`/me/sessions`, admin `/users/:id/{logins,sessions}`)

**Files:**
- Create: `src/account/devices.service.ts`, `src/account/user-activity.controller.ts`
- Modify: `src/account/account.controller.ts`, `src/account/account.module.ts`, `test/phase2.e2e-spec.ts`

**Interfaces:**
- Consumes: `SessionService.{list, revoke, revokeAll}`, `SignInService.signOut`, `CurrentSession`, `parseUserAgent`, `normalizeIp`, `locationView`, `AuditService`.
- Produces: `DevicesService.{list(userId, currentId?), revoke(userId, sessionId, by), revokeAll(userId, by, except?)}`.

- [ ] **Step 1: `src/account/devices.service.ts`.**

```ts
import { Injectable } from '@nestjs/common';
import { SessionService, type SessionRecord } from '@nestjs/authentication';
import { AuditService } from '../audit/audit.service.js';
import { AppError, ErrorCode } from '../common/errors.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { normalizeIp } from './geoip.service.js';
import { locationView } from './location.js';
import { parseUserAgent } from './user-agent.js';

type By = 'self' | 'admin';
const meta = (s: SessionRecord) => (s.metadata ?? {}) as { ip?: string; userAgent?: string };

/** "Your devices": the user's live sessions, described for people. */
@Injectable()
export class DevicesService {
  constructor(
    private readonly sessions: SessionService,
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(userId: string, currentId?: string) {
    const sessions = await this.sessions.list(userId);
    const ips = [...new Set(sessions.map((s) => (meta(s).ip ? normalizeIp(meta(s).ip!) : null)).filter((ip): ip is string => !!ip))];
    const known = ips.length ? await this.prisma.base.ipLocation.findMany({ where: { ip: { in: ips } } }) : [];
    const byIp = new Map(known.map((l) => [l.ip, l]));
    return sessions
      .map((s) => {
        const ip = meta(s).ip ? normalizeIp(meta(s).ip!) : null;
        const loc = ip ? byIp.get(ip) : undefined;
        return {
          id: s.id,
          createdAt: s.createdAt,
          lastActiveAt: s.lastActiveAt,
          ip,
          ...parseUserAgent(meta(s).userAgent),
          location: locationView(loc ? { status: loc.status, countryCode: loc.countryCode, region: loc.region, city: loc.city } : null),
          current: s.id === currentId,
        };
      })
      .sort((a, b) => Number(b.current) - Number(a.current) || b.lastActiveAt.getTime() - a.lastActiveAt.getTime());
  }

  /** `revoke()` refuses an id of another user, so a URL id needs no separate ownership check. */
  async revoke(userId: string, sessionId: string, by: By): Promise<void> {
    if (!(await this.sessions.revoke(sessionId, { userId }))) throw new AppError(404, ErrorCode.SESSION_NOT_FOUND, 'Session not found');
    await this.audit.log({ action: 'session.revoked', entity: 'users', entityId: userId, meta: { sessionId, by, count: 1 } });
  }

  /** Every session of the user except `except`; returns how many ended. */
  async revokeAll(userId: string, by: By, except?: string): Promise<number> {
    const count = (await this.sessions.list(userId)).filter((s) => s.id !== except).length;
    await this.sessions.revokeAll(userId, except ? { except } : {});
    await this.audit.log({ action: 'session.revoked', entity: 'users', entityId: userId, meta: { by, all: true, count } });
    return count;
  }
}
```

- [ ] **Step 2: Own sessions routes.** In `src/account/account.controller.ts`:
  - inject `private readonly devices: DevicesService` and `private readonly signIn: SignInService`;
  - add imports: `Delete`, `Param` from `@nestjs/common`; `CurrentSession`, `SignInService`, `type SessionRecord` from `@nestjs/authentication`; `DevicesService` from `./devices.service.js`;
  - add the module-level const and the four routes:

```ts
const sessionId = z.string().regex(/^[\w-]{16,128}$/);
```

```ts
  @Get('sessions')
  sessions(@CurrentUser() user: AuthUser, @CurrentSession() session: SessionRecord) {
    return this.devices.list(user.id, session.id);
  }

  /** Signing out the current session also clears this browser's cookie. */
  @Delete('sessions/:id')
  async revokeSession(@CurrentUser() user: AuthUser, @CurrentSession() session: SessionRecord, @Param('id', { schema: sessionId }) id: string) {
    if (id === session.id) {
      await this.signIn.signOut(); // also emits sign-out, logged as auth.logout
      return { revoked: 1 };
    }
    await this.devices.revoke(user.id, id, 'self');
    return { revoked: 1 };
  }

  /** Signs out every other device; this one stays signed in. */
  @Delete('sessions')
  async revokeOtherSessions(@CurrentUser() user: AuthUser, @CurrentSession() session: SessionRecord) {
    return { revoked: await this.devices.revokeAll(user.id, 'self', session.id) };
  }
```

- [ ] **Step 3: Admin routes `src/account/user-activity.controller.ts`.**

```ts
import { Controller, Delete, Get, Param, Query } from '@nestjs/common';
import { ApiCookieAuth } from '@nestjs/swagger';
import { z } from 'zod';
import { AppError, ErrorCode } from '../common/errors.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RequirePermission } from '../rbac/permission.policy.js';
import { DevicesService } from './devices.service.js';
import { loginListQuerySchema, LoginHistoryService } from './login-history.service.js';

const id = z.uuid();
const sessionId = z.string().regex(/^[\w-]{16,128}$/);

/** Admins: any user's login history and devices, and remote sign-out. */
@ApiCookieAuth()
@Controller('users')
@RequirePermission('user.manage')
export class UserActivityController {
  constructor(
    private readonly devices: DevicesService,
    private readonly history: LoginHistoryService,
    private readonly prisma: PrismaService,
  ) {}

  @Get(':id/logins')
  async logins(@Param('id', { schema: id }) userId: string, @Query({ schema: loginListQuerySchema }) query: z.infer<typeof loginListQuerySchema>) {
    await this.exists(userId);
    return this.history.list(userId, query);
  }

  @Get(':id/sessions')
  async sessions(@Param('id', { schema: id }) userId: string) {
    await this.exists(userId);
    return this.devices.list(userId);
  }

  @Delete(':id/sessions/:sessionId')
  async revoke(@Param('id', { schema: id }) userId: string, @Param('sessionId', { schema: sessionId }) sid: string) {
    await this.exists(userId);
    await this.devices.revoke(userId, sid, 'admin');
    return { revoked: 1 };
  }

  @Delete(':id/sessions')
  async revokeAll(@Param('id', { schema: id }) userId: string) {
    await this.exists(userId);
    return { revoked: await this.devices.revokeAll(userId, 'admin') };
  }

  private async exists(userId: string) {
    if (!(await this.prisma.base.user.findUnique({ where: { id: userId }, select: { id: true } })))
      throw new AppError(404, ErrorCode.USER_NOT_FOUND, 'User not found');
  }
}
```

In `account.module.ts`: `controllers: [AccountController, UserActivityController]`, and add `DevicesService` to `providers`.

- [ ] **Step 4: e2e.** In `test/phase2.e2e-spec.ts`, add:

```ts
  describe('devices', () => {
    let danaId: string;
    beforeAll(async () => {
      danaId = await createUser('dana@topcity.test', roles.Salesperson!.id, 'dana-password');
    });
    const signIn = (headers: Record<string, string> = {}) => login('dana@topcity.test', 'dana-password', headers);

    it('lists devices with the current one first, then signs out another one', async () => {
      const phone = await signIn({ 'User-Agent': IPHONE, ...PUBLIC_IP });
      const laptop = await signIn({ 'User-Agent': CHROME_WIN });
      const list = (await as(laptop).get('/me/sessions').expect(200)).body.data;
      expect(list[0]).toMatchObject({ current: true, browser: 'Chrome 131', os: 'Windows', deviceType: 'desktop' });
      const other = list.find((s: any) => s.os === 'iOS 17');
      expect(other).toMatchObject({ current: false, ip: '8.8.8.8', deviceType: 'mobile' });

      await as(laptop).delete(`/me/sessions/${other.id}`).expect(200);
      await as(phone).get('/me').expect(401);
      expect(errorOf(await as(laptop).delete(`/me/sessions/${other.id}`).expect(404))).toBe('SESSION_NOT_FOUND');
      expect(await lastAudit({ action: 'session.revoked', entityId: danaId })).toMatchObject({ meta: { by: 'self', count: 1 } });
    });

    it('a device shows its location once the IP was looked up', async () => {
      const cookie = await signIn(PUBLIC_IP);
      await waitForLocation(danaId);
      const mine = (await as(cookie).get('/me/sessions').expect(200)).body.data.find((s: any) => s.current);
      expect(mine.location).toEqual({ status: 'RESOLVED', countryCode: 'IN', country: 'India', region: 'GJ', city: 'Surat' });
    });

    it('"sign out all other devices" keeps this one', async () => {
      const a = await signIn();
      const b = await signIn();
      const here = await signIn();
      const res = await as(here).delete('/me/sessions').expect(200);
      expect(res.body.data.revoked).toBeGreaterThanOrEqual(2);
      await as(here).get('/me').expect(200);
      await as(a).get('/me').expect(401);
      await as(b).get('/me').expect(401);
    });

    it('signing out the current device signs this browser out', async () => {
      const here = await signIn();
      const current = (await as(here).get('/me/sessions').expect(200)).body.data.find((s: any) => s.current);
      await as(here).delete(`/me/sessions/${current.id}`).expect(200);
      await as(here).get('/me').expect(401);
    });

    it('admins see and end any user’s sessions; others get 403; unknown user 404', async () => {
      const s = await signIn();
      expect((await as(adminCookie).get(`/users/${danaId}/sessions`).expect(200)).body.data.length).toBeGreaterThanOrEqual(1);
      expect((await as(adminCookie).get(`/users/${danaId}/logins?limit=2`).expect(200)).body.meta.nextCursor).toBeTruthy();
      await as(salesCookie).get(`/users/${danaId}/sessions`).expect(403);
      await as(adminCookie).delete(`/users/${danaId}/sessions`).expect(200);
      await as(s).get('/me').expect(401);
      expect(await lastAudit({ action: 'session.revoked', entityId: danaId })).toMatchObject({ actorId: adminId, meta: { by: 'admin', all: true } });
      expect(errorOf(await as(adminCookie).get('/users/00000000-0000-4000-8000-000000000000/sessions').expect(404))).toBe('USER_NOT_FOUND');
    });
  });
```

- [ ] **Step 5: Verify and commit.** Run `npx tsc --noEmit && npm run lint && npx vitest run` and the e2e suite. Expected: all pass.

```bash
git add src/account test/phase2.e2e-spec.ts
git commit -m "feat(server): devices - list sessions with device and location, sign out one, all others, or (admin) any user's"
```

---

### Task 10: Apply to the app database, docs, final verification

**Files:**
- Modify: `docs/TASKS.md`

- [ ] **Step 1: Full verification.**

```bash
npx tsc --noEmit && npm run lint && npx vitest run
PRISMA_USER_CONSENT_FOR_DANGEROUS_AI_ACTION="yes" npm run test:e2e
```

Expected: all unit tests pass; e2e = 40 foundation + all Phase 2 tests pass.

- [ ] **Step 2: Apply to the app database** (additive: new tables and columns, nothing dropped):

```bash
npx prisma migrate status   # expect: 1 migration not yet applied
npx prisma migrate deploy
npm run seed                # roles synced; "Dropdown values added: 263" on the first run
```

Then smoke the running API against it:
- `GET /settings/branding` → `{ crmName, logoUrl }`.
- `/docs` lists `/settings`, `/lookups/{list}`, `/me/logins`, `/me/sessions` and `/users/{id}/sessions`.

- [ ] **Step 3: Tracker.** Replace the Phase 2 section of `docs/TASKS.md` with:

```markdown
## Phase 2: Settings, dropdown lists, profile and devices
Spec: [specs/2026-12-18-phase-2-settings-account-design.md](specs/2026-12-18-phase-2-settings-account-design.md) · Plan: [plans/2026-12-18-phase-2-settings-account.md](plans/2026-12-18-phase-2-settings-account.md)

- [x] Company settings: CRM name, logo, company details, timezone (`/settings`; public `/settings/branding`)
- [x] Dropdown lists: Type, Source, Grade, Business type, Country (`/lookups/:list`; 249 ISO countries seeded)
- [x] Profile: view, edit name/phone/avatar, change password (other devices signed out)
- [x] Login history: every sign-in step with IP, device and location (api.country.is, background, cached), 12 months
- [x] Devices: list sessions, sign out one / all others; admins for any user
```

Tick each item only if its tests passed in Step 1.

- [ ] **Step 4: Commit.**

```bash
git add docs/TASKS.md
git commit -m "docs: Phase 2 complete"
```

---

## Self-review notes

**Spec coverage:**

| Spec section | Task |
|---|---|
| §2.1 settings | 2, 4 |
| §2.2 lookups | 2, 3 |
| §2.3 user columns | 2, 8 |
| §2.4 login_events | 2, 7 |
| §2.5 ip_locations | 2, 6 |
| §2.6 devices | 9 |
| §3.1 | 4 |
| §3.2 | 3 |
| §3.3 | 7 (`/me/logins`), 8, 9 |
| §3.4 | 9 |
| §3.5 | 1 |
| §3.6 | 8 (`user.profile_updated`, `user.password_changed`), 9 (`session.revoked`) |
| §4.1 | 7 |
| §4.2 | 5 |
| §4.3 | 6 |
| §4.4 | 7 (`LoginHistoryJob`, its own 03:00 cron rather than inside the audit job: same schedule, separate module) |
| §5 tests | across 3 to 9 |

**Checked against the code:** `CredentialsService` (currently 2 constructor args; its spec's `setup()` builds it at line 10), `MeController`, `Page(items, nextCursor)`, `AuditService.log({action, entity, entityId, meta})`, `RequestContext.get()`, and the `sign-in` / `mfa-verified` / `mfa-failed` event shapes in `@nestjs/authentication`.

**Compatibility:** Phase 1's `GET /me` lived in `MeController` and moves to `AccountController`. Its response is a superset of the old one (`departmentId`, `role`, `permissions` and `mfaEnabled` are kept), so the foundation tests still apply.
