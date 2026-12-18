# Phase 1 Foundation: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task by task. Steps use checkbox (`- [ ]`) syntax for tracking. When a task is done and its tests pass, tick it here **and** in `docs/TASKS.md`.

**Goal:** Users, departments, sign-in (email/password + Google), RBAC with built-in and custom roles, and an append-only event log kept for 1 year.

**Architecture:** One NestJS 12 app on Express.
- Prisma 7 (`prisma-client` generator, `@prisma/adapter-pg`) on PostgreSQL 16 (Supabase).
- Auth comes from `@nestjs/authentication`: our code supplies the stores and handlers.
- Authorization comes from `@nestjs/authorization`: one `PermissionPolicy`.
- Data changes are logged by a Postgres trigger. The actor is passed in with `set_config` from a Prisma extension.

**Tech stack:** NestJS 12.x, @nestjs/authentication 1.0, @nestjs/authorization 1.0, @nestjs/mail 1.0, @nestjs/schedule 12, @nestjs/throttler 6, @nestjs/config 12, Prisma 7.10, pg, Zod 4, Vitest 4.

**Spec:** `docs/specs/2026-12-18-foundation-design.md`

## Global constraints
- ESM: relative imports end in `.js`; tests use `vi.fn()`.
- Every input is validated with Zod: `@Body({ schema })` and `StandardSchemaValidationPipe`.
- Emails are trimmed and lowercased at the boundary. The unique index is on `email`.
- 401 = not signed in. 403 = signed in but not allowed. A record outside the user's scope = 404. A unique violation (23505) = 409.
- Secret columns never leave the repository layer and never reach `audit_log`.
- Session: idle timeout `30m`, absolute limit `7d`. Reset link `1h`. Invite link `72h`.
- Audit retention: drop partitions whose whole month is older than 12 months.

## Spec simplifications made during planning (same guarantees)
| Spec | Plan | Why |
|---|---|---|
| `ltree` department path | `parentId` + recursive CTE | Prisma can't query `ltree`; the tree is small; no path maintenance needed |
| `citext` email | Lowercase in Zod + plain unique | No extension needed |
| Separate app DB role for append-only | `BEFORE UPDATE/DELETE/TRUNCATE` trigger on `audit_log` raising an error | Works for every role on Supabase; only `audit_maintain()` drops partitions |

## File map
```
prisma.config.ts
prisma/schema.prisma
prisma/migrations/<ts>_init/migration.sql      tables (generated) + audit SQL (hand-written)
prisma/seed.ts                                 built-in roles + first admin
src/config/env.ts                              Zod env schema
src/common/request-context.ts                  ALS: requestId, ip, userAgent
src/common/request-context.middleware.ts
src/common/http-exception.filter.ts            error shape + 23505 → 409
src/prisma/prisma.service.ts                   client + actor extension + tx()
src/prisma/prisma.module.ts
src/audit/audit.service.ts                     log(), list()
src/audit/audit.controller.ts                  GET /audit-logs
src/audit/audit-retention.job.ts               daily audit_maintain()
src/audit/auth-events.listener.ts              AuthenticationEvents → audit_log
src/audit/audit.module.ts
src/rbac/permissions.ts                        PERMISSIONS, isPermission()
src/rbac/scope.ts                              scopeWhere()
src/rbac/permission.policy.ts                  @Policy: has(user, code)
src/rbac/roles.service.ts / roles.controller.ts / rbac.module.ts
src/departments/departments.service.ts / .controller.ts / .module.ts
src/users/users.repository.ts                  only file that reads passwordHash
src/users/users.service.ts / users.controller.ts / users.module.ts
src/auth/auth-store.ts                         Prisma SessionStore + EmailTokenStore + OidcStateStore + MfaStore
src/auth/session-auth.provider.ts
src/auth/password-reset.handler.ts
src/auth/google.resolver.ts
src/auth/invites.service.ts
src/auth/auth.controller.ts
src/auth/auth.module.ts
src/mail/mail.module.ts + templates            invite, reset
src/types/auth.d.ts                            AuthenticationTypes augmentation
test/e2e/*.e2e-spec.ts                         needs TEST_DATABASE_URL
```

---

### Task 1: Config, Prisma and the error shape
**Files:** `src/config/env.ts`, `prisma.config.ts`, `prisma/schema.prisma` (generator + datasource only), `src/prisma/*`, `src/common/*`, `src/main.ts`, `src/app.module.ts`; remove the sample `AppController`/`AppService`.
**Produces:** `Env` type, `PrismaService`, `RequestContext.get(): { requestId, ip?, userAgent? } | undefined`, error filter.
- [ ] Test: `env.spec.ts`. A missing `DATABASE_URL` throws; a valid env parses; `SESSION_SECRET` must be at least 32 characters.
- [ ] Implement `ConfigModule.forRoot({ validate })`, request-ID middleware (honours an incoming `x-request-id`), and the exception filter.
- [ ] `npm run build` and `npm test` pass.

### Task 2: Schema and the audit SQL
**Files:** `prisma/schema.prisma`, `prisma/migrations/0001_init/migration.sql`.
**Produces:** models `User`, `Role`, `Department`, `Session`, `EmailToken`, `OidcState`, `Invite`, `MfaTotp`, `MfaRecoveryCode`, `MfaFailure`, `AuditLog`; enums `UserStatus`, `DataScope`, `ActorType`; SQL functions `audit_row()`, `audit_maintain()`.
- [ ] Write the models. Generate the SQL offline: `prisma migrate diff --from-empty --to-schema prisma/schema.prisma --script`.
- [ ] Hand-edit: make `audit_log` `PARTITION BY RANGE (created_at)` with partitions in schema `audit_parts` (outside Prisma's view, so no drift), plus a DEFAULT partition.
- [ ] Add `audit_row()` (actor from `current_setting('app.actor_id', true)`; strips `password_hash` and `secret`; on UPDATE `after` holds changed keys only and a no-op update is skipped) and attach it to `users`, `roles`, `departments`.
- [ ] Add the append-only guard trigger and `audit_maintain(retain_months int default 12)`, which creates the partitions for this month and the next 2 and drops older ones.
- [ ] Check: `prisma validate` passes and `prisma generate` succeeds. The DB check runs in Task 12.

### Task 3: Actor context and AuditService
**Files:** `src/prisma/prisma.service.ts`, `src/audit/audit.service.ts`, `src/audit/auth-events.listener.ts`.
**Consumes:** `RequestContext`, `AuthenticationContext`.
**Produces:**
- `PrismaService.db`: extended client; each write op runs `[set_config × 4, query]` in one batch transaction.
- `PrismaService.tx(fn)`: interactive transaction with the context set first.
- `AuditService.log({ action, entity?, entityId?, meta?, actorId? })`.
- [ ] Test (unit, mocked `$transaction`): a write op sends `set_config` with the current actor and request ID; a read op does not.
- [ ] Implement. The listener maps auth events (`sign-in`, `sign-out`, `password-reset`, `password-reset-requested`, `mfa-enabled`, `mfa-disabled`, `mfa-failed`, `refresh-token-reused`) to `auth.*` actions.

### Task 4: RBAC core
**Files:** `src/rbac/permissions.ts`, `src/rbac/scope.ts`, `src/rbac/permission.policy.ts` + specs.
**Produces:**
- `PERMISSIONS` (readonly tuple), `Permission` type, `PERMISSION_GROUPS`, `isPermission(s)`
- `AuthUser = { id, email, name, status, roleId, role: { name, permissions, dataScope, isSystem }, departmentId, scopeDepartmentIds: string[] }`
- `scopeWhere(user, ownerField = 'ownerId')`: Prisma `where`
- `PermissionPolicy.has(user, code)`, used as `@Can(PermissionPolicy, 'has', () => ['role.manage'])`
- [ ] Tests: `scopeWhere` for each of the 4 scopes; `has` is true or false correctly; an unknown code is false.
- [ ] Implement.

### Task 5: Roles
**Files:** `src/rbac/roles.service.ts`, `roles.controller.ts`, `rbac.module.ts`, `prisma/seed.ts`.
**Routes:**
- `GET /permissions` (any signed-in user)
- `GET /roles` (`role.manage` or `user.manage`)
- `POST /roles`, `PATCH /roles/:id`, `DELETE /roles/:id`, `POST /roles/:id/clone` (`role.manage`)
- [ ] Tests (service, mocked prisma): updating or deleting a system role → 403; deleting a role in use → 409; unknown permission → 400; clone copies the permissions and sets `isSystem=false`.
- [ ] Implement. The seed upserts Admin, Manager, Salesperson and Viewer by name, plus the first admin from `SEED_ADMIN_EMAIL`.

### Task 6: Departments
**Files:** `src/departments/*`.
**Routes:** `GET /departments` (tree; any signed-in user), plus `POST`, `PATCH /:id` (name, parentId) and `DELETE /:id` (`department.manage`).
**Produces:** `DepartmentsService.subtreeIds(id): Promise<string[]>` (recursive CTE).
- [ ] Tests: moving a department under its own descendant → 400; deleting one that has children or users → 409.
- [ ] Implement.

### Task 7: Sessions, login and the mail module
**Files:** `src/auth/*` (store, session provider, controller, reset handler), `src/mail/*`, `src/users/users.repository.ts`, `src/types/auth.d.ts`.
**Routes:**
- `POST /auth/login` (200)
- `POST /auth/logout` (204)
- `GET /me`
- `POST /auth/password/forgot` (202)
- `POST /auth/password/reset` (200)
- [ ] Contract test: run `authenticationStoreContract()` from `@nestjs/authentication/testing` against the Prisma store (in Task 12, with the DB).
- [ ] Unit test: a disabled user → validate returns null; a wrong password and an unknown email give the same 401 body; a failed login writes `auth.login.failed`.
- [ ] Implement:
  - `AuthenticationModule.forRootAsync` (session `idleTtl:'30m'`, `absoluteTtl:'7d'`, passwordReset `url`)
  - `ThrottlerModule` on the auth routes
  - `app.enableCsrfProtection({ trustedOrigins: [WEB_ORIGIN] })` in `main.ts`, plus CORS limited to `WEB_ORIGIN` with credentials
  - `MailModule` with `SmtpTransport` from env, or `LogMailTransport` when `SMTP_HOST` is unset (dev)

### Task 8: Users and invites
**Files:** `src/users/users.service.ts`, `users.controller.ts`, `src/auth/invites.service.ts`.
**Routes:** all need `user.manage`:
- `GET /users`
- `POST /users` (creates an INVITED user and emails the invite)
- `PATCH /users/:id` (name, roleId, departmentId)
- `POST /users/:id/disable`, `POST /users/:id/enable`, `POST /users/:id/resend-invite`

Public: `POST /auth/invite/accept { token, password }`.
- [ ] Tests:
  - demoting or disabling the last active Admin → 409
  - disabling revokes sessions
  - an expired or used invite → 400
  - accepting sets the password, makes the user ACTIVE and burns the token
  - a duplicate email → 409
- [ ] Implement. Invite tokens are 32 random bytes, stored as sha256, single use, consumed with `DELETE … RETURNING`.

### Task 9: Google sign-in
**Files:** `src/auth/google.resolver.ts`, plus routes in `auth.controller.ts`.
**Routes:** `GET /auth/oidc/google` → redirect; `GET /auth/oidc/google/callback` → redirect.
- [ ] Tests (resolver unit):
  - an unknown email → null
  - a DISABLED user → null
  - an unverified email → null
  - an INVITED user → linked, `googleSub` set, user becomes ACTIVE
  - a known `googleSub` → that user
- [ ] Implement with the `google()` preset. The provider is skipped when `GOOGLE_CLIENT_ID` is unset.

### Task 10: Audit API and retention
**Files:** `src/audit/audit.controller.ts`, `audit-retention.job.ts`.
**Routes:** `GET /audit-logs?actorId&action&entity&entityId&from&to&cursor&limit` (`audit.view`).
- [ ] Tests: the cursor round-trips; `limit` is capped at 200.
- [ ] Implement. `@Cron('0 3 * * *')` calls `SELECT audit_maintain(12)` and also runs it once at startup.

### Task 11: TOTP 2FA
**Routes:** `POST /me/mfa/enroll`, `POST /me/mfa/confirm`, `DELETE /me/mfa`, `POST /auth/mfa/verify`. `GET /users` shows `mfaEnabled`.
- [ ] Implement the MFA store contract in `auth-store.ts`; `mfa.encryption.keys=[ENCRYPTION_KEY]`.
- [ ] Contract test (Task 12).

### Task 12: e2e against a real DB (blocked until `TEST_DATABASE_URL` is set)
- [ ] `test/setup-db.ts`: `prisma migrate reset --force --skip-seed` against `TEST_DATABASE_URL`.
- [ ] Store contract tests: sessions, emailTokens, oidcStates, mfa.
- [ ] Flows: invite → accept → login → `/me`; Salesperson `POST /roles` → 403, Admin → 201; system role PATCH → 403.
- [ ] Audit: a user update writes a row with the actor and the changed fields only; a raw SQL update → `SYSTEM`; `UPDATE audit_log` raises; `audit_maintain` drops a partition 13 months old and keeps one 11 months old.
