# Foundation Design: Auth, RBAC, Event Log

Date: 2026-12-18
Status: Approved (design); awaiting spec review
Sub-project: 1 of N (see [../TASKS.md](../TASKS.md))

## 1. Context

TopCity CRM is a new backend replacing the Supabase app at `D:\Vraj\TopCity Light(vercel)`.
It is built for **one company (TopCity)**, not as a SaaS product.

Changes from the 18 Dec 2026 tech stack report:

| Report | Decision |
|---|---|
| NestJS on Fastify | **NestJS 12 on Express** (`@nestjs/platform-express`, already scaffolded) |
| Better Auth | **`@nestjs/authentication` + `@nestjs/authorization`** (first-party) |
| Multi-tenant: `tenant_id`, tenant RLS, organization plugin, CASA | **Dropped.** One company, one database |
| Google sign-in only | **Google sign-in + email/password** |
| Gmail for reading, SMTP.com for sending | **Configurable providers for both sending and reading** (Email sub-project) |
| No system mail | **System mail via `@nestjs/mail` + Resend** (invites, password reset) |

Unchanged: Prisma + PostgreSQL 16, Redis + BullMQ (added when the Email sub-project needs it), Zod validation, Vitest + Supertest + Testcontainers.

### Simplifications made during planning (same guarantees)
- **Department tree:** `parentId` plus a recursive CTE instead of `ltree`. Prisma can't query `ltree`, and the tree is small. Wherever this spec says `path`, read it as "subtree from the CTE".
- **Email:** trimmed and lowercased at the API boundary, with a plain unique index, instead of `citext`.
- **Append-only audit log:** a `BEFORE UPDATE/DELETE/TRUNCATE` trigger raises an error for **every** role, instead of a separate app DB role. Only `audit_maintain()` removes data, by dropping whole old partitions.

## 2. Scope

In scope:
- Users, departments (tree), sign-in (Google + email/password), invites, password reset, optional TOTP 2FA.
- Roles and permissions: built-in roles and custom roles, plus a data scope per role.
- Event log of every data change (by a user or the system) and every security or sensitive action, kept for 1 year.

Out of scope here (later sub-projects): customers, products, email, settings, dropdown lists.

## 3. Data model (Prisma)

```
User
  id            uuid pk
  email         citext unique
  name          text
  passwordHash  text?            -- null for Google-only users
  googleSub     text? unique
  roleId        uuid fk Role
  departmentId  uuid? fk Department
  status        enum(INVITED, ACTIVE, DISABLED)
  totpSecret    text?            -- encrypted AES-256-GCM
  lastLoginAt   timestamptz?
  createdAt, updatedAt

Role
  id            uuid pk
  name          text unique
  description   text
  isSystem      boolean          -- built-in: read-only
  permissions   text[]           -- codes from PERMISSIONS constant
  dataScope     enum(OWN, DEPT, DEPT_TREE, ALL)
  createdAt, updatedAt

Department
  id            uuid pk
  name          text
  parentId      uuid? fk Department
  path          ltree            -- e.g. root.sales.export; GiST index

Session        -- store for @nestjs/authentication sessions
Invite         -- tokenHash (sha256), userId, expiresAt (72h), usedAt
PasswordReset  -- tokenHash (sha256), userId, expiresAt (1h), usedAt
AuditLog       -- see §6
```

## 4. RBAC

### Permissions
- Defined in code, in **one constant** (`src/rbac/permissions.ts`). There is no permissions table.
- Initial set:
  `customer.read|create|update|delete|transfer_pool|import|export`,
  `mail.send|read_others|settings.manage`, `product.manage`,
  `user.manage`, `role.manage`, `department.manage`, `audit.view`, `settings.manage`.
- `GET /permissions` returns the list, grouped, so the UI can render it.
- Role writes reject unknown codes (400).

### Roles
- **Built-in roles** (`isSystem = true`) are seeded: **Admin** (all permissions, ALL), **Manager** (DEPT_TREE), **Salesperson** (OWN), **Viewer** (read-only, OWN).
  - **Locked:** any update or delete returns 403.
  - **Clone:** `POST /roles/:id/clone` copies a role into a new custom role.
- **Custom roles** are fully editable: name, description, permissions, data scope.
  - A role that is still assigned to users cannot be deleted (409).
- **One role per user.**
- **The last active Admin** cannot be demoted, disabled or deleted. This is checked in a transaction.

### Enforcement
1. Global authentication guard. Every route requires sign-in unless it is marked `@Public()`.
2. `@nestjs/authorization` policy: a route declares `@Can(PermissionPolicy, 'customer.read')`. Routes that declare nothing are denied.
3. The user and their role are **reloaded on every request**, so a role change takes effect at once.
4. Data scope: `scopeWhere(user)` returns the Prisma `where` filter that services add to their queries:
   - OWN → `ownerId = user.id`
   - DEPT → `owner.departmentId = user.departmentId`
   - DEPT_TREE → `owner.department.path <@ user.department.path`
   - ALL → `{}`
5. Denied answers: 401 when not signed in, 403 when signed in but not allowed. A record outside the user's scope returns 404.

## 5. Authentication

- **Admin invite only.** There is no public signup.
  1. The admin calls `POST /users` with email, name, role and department. The user is created as `INVITED`.
  2. An invite email is **sent automatically** with a one-time link. The token is stored hashed and expires in 72h. `POST /users/:id/resend-invite` sends a new one.
  3. The user opens the link and either:
     - sets a password (`POST /auth/invite/accept`), or
     - signs in with Google using the **same email**.
  4. Either way the user becomes `ACTIVE`.
- **Email/password sign-in:** `POST /auth/login` (200).
  - Passwords are hashed with `PasswordHasher` (scrypt) and checked timing-safe.
  - Every failure gives the same error.
- **Google sign-in** uses the OIDC provider of `@nestjs/authentication`.
  - Only emails that already exist and are not `DISABLED` are allowed.
  - `googleSub` is stored the first time.
- **Password reset:** `POST /auth/password/forgot` always answers 202 and emails a link (expires in 1h). `POST /auth/password/reset` sets the new password and revokes all of that user's sessions.
- **Sessions:**
  - Stored in Postgres.
  - Cookie: httpOnly, Secure, SameSite=Lax.
  - CSRF protection on state-changing requests.
  - Idle timeout 30 min, absolute limit 7 days.
- **Rate limits:** `@nestjs/throttler` on login, forgot-password and invite-accept, per IP and per email.
- **2FA (TOTP)** is optional per user. An admin can see who has it turned on.
- **Disabling a user** revokes all of their sessions.
- **System mail:** `@nestjs/mail` with its `ResendTransport` (`RESEND_API_KEY`, `MAIL_FROM`). `MAIL_FROM` must be on a domain verified in Resend. Each send has an idempotency key (`user-invite/<invite id>`, `password-reset/<sha256 of the link>`), so the mailer's retries never deliver a link twice. Without a key (dev, tests) mail is written to the log. This is only for system mail; the Email sub-project (Phase 5) handles user mailboxes.

## 6. Event log

### Table
```
audit_log  (PARTITION BY RANGE (created_at), one partition per month)
  id          bigint identity
  created_at  timestamptz default now()
  actor_type  enum(USER, SYSTEM)
  actor_id    uuid?            -- null when SYSTEM
  action      text             -- INSERT/UPDATE/DELETE or e.g. auth.login.failed
  entity      text?            -- table / record type
  entity_id   text?
  before      jsonb?
  after       jsonb?           -- for UPDATE: changed columns only
  ip          inet?
  user_agent  text?
  request_id  text?
  meta        jsonb?           -- extra context (e.g. email tried on failed login)
  PK (id, created_at)
  indexes: (entity, entity_id), (actor_id, created_at), (action, created_at)
```

### What is captured
1. **Every data change.** A generic trigger `audit_row()` runs AFTER INSERT/UPDATE/DELETE on every business table (users, roles, departments, and every later table).
   - The actor and request come from `current_setting('app.actor_id', true)`, `app.request_id`, `app.ip` and `app.user_agent`. A Prisma client extension sets these with `set_config(..., true)` in the same transaction as each write.
   - When the actor is not set, the row is logged as `SYSTEM`. This covers scripts, scheduled jobs, migrations and manual SQL.
   - Secret columns (`passwordHash`, `totpSecret`, token hashes) are removed from `before` and `after`.
   - The `Session` table is excluded; sessions are logged as app events instead.
2. **App events,** written by `AuditService.log()`:
   - auth: login, login failed, logout, Google link, password set/reset, 2FA on/off, session revoked
   - admin: user invited, invite resent, user disabled/enabled, role changed, role permissions changed
   - sensitive actions (added by later sub-projects): export, import, read another user's mail, mail sent, file downloaded

### Protection and retention
- **Append-only.** The app's DB role has `INSERT, SELECT` only on `audit_log`: no UPDATE, DELETE or TRUNCATE.
  - The owner role runs migrations; the app role runs the API.
- **One year retention.** A daily `@nestjs/schedule` job calls `audit_maintain()` (`SECURITY DEFINER`, owned by the owner role). It:
  - creates the partitions for next month and the month after;
  - drops partitions whose whole range is older than 12 months.
  - This means rows are kept for at least 12 months and at most 13.
- A DEFAULT partition catches any row the job missed, so inserts never fail.

### API
`GET /audit-logs` requires `audit.view`.
- Filters: actor, action, entity, entityId, date range.
- Paging is cursor-based on `(created_at, id)`.

## 7. Errors and validation

- Every input is validated with Zod through `StandardSchemaValidationPipe`.
- Every response has one envelope, so the client always checks `success` first:
  - success: `{ success: true, statusCode, data, meta?, requestId }`. A list returns `Page`, which becomes `data: items, meta: { nextCursor }`.
  - error: `{ success: false, statusCode, errorCode, message, details?, requestId }`. `errorCode` is a stable UPPER_SNAKE code from `src/common/errors.ts`; services throw `AppError(status, code, message, details?)`.
  - Validation: 400 `VALIDATION_ERROR`, `details: [{ field, message }]` (at most 20).
  - Status codes: 201 for creates, 200 for other successes (no 204, so the envelope is always there), 202 for forgot-password. The Google redirects (302) are marked `@RawResponse()` and not wrapped.
  - Unknown errors: 500 `INTERNAL_ERROR` with a generic message; the details go to the log only.
- Every table has `created_at` and `updated_at` (`timestamptz`, default `now()`). A `touch_updated_at` trigger keeps `updated_at` right for raw SQL updates too. `audit_log` rows never change, so its `updated_at` always equals `created_at`.
- Every request gets a request ID, which is also written to `audit_log.request_id`.
- A Postgres unique violation (23505) returns 409 `ALREADY_EXISTS`, and a foreign-key violation (23503) returns 409 `IN_USE`. Nothing is pre-checked.

## 8. Testing

- **Unit:** `scopeWhere` for each scope; the permission policy; the role service rules (locked built-in roles, the last Admin, unknown permission codes).
- **e2e** (Testcontainers Postgres 16, real migrations):
  - invite → accept → login → `GET /me`
  - Salesperson gets 403 on `POST /roles`; Admin gets 201
  - a built-in role update returns 403; a clone is editable
  - updating a user writes an `audit_log` row with the right actor and changed fields
  - a raw SQL write with no actor is logged as `SYSTEM`
  - the app DB role cannot UPDATE or DELETE `audit_log`
  - `audit_maintain()` drops a partition 13 months old and keeps the one 11 months old
- In tests, mail goes to `InMemoryMailTransport`.

## 9. Configuration (env)

`DATABASE_URL` (app role), `DATABASE_OWNER_URL` (migrations), `SESSION_SECRET`, `ENCRYPTION_KEY` (32 bytes, base64), `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `APP_URL`, `WEB_ORIGIN`, `RESEND_API_KEY`, `MAIL_FROM`, `PORT`.
All values are validated at startup with `@nestjs/config` and a Zod schema.
