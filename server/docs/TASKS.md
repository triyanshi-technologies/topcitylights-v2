# TopCity CRM Backend: Task Tracker

A task is ticked `[x]` only after it is implemented **and** its tests pass.
Each sub-project gets its own spec in `docs/specs/` before any work on it starts.

Stack: NestJS 12 (Express), Prisma, PostgreSQL 16, Zod, Vitest. Single company, no SaaS.

---

## Phase 1: Foundation: Auth, RBAC, Event Log ✅ (2026-12-18, 40/40 e2e + 69 unit tests)
Spec: [specs/2026-12-18-foundation-design.md](specs/2026-12-18-foundation-design.md) · Plan: [plans/2026-12-18-phase-1-foundation.md](plans/2026-12-18-phase-1-foundation.md)

Legend: `[x]` verified by unit tests and/or the e2e suite (`test/foundation.e2e-spec.ts`) against real Postgres (Supabase, Postgres 17), plus a run of the API against the app database.

### 1.1 Setup
- [x] `@nestjs/config` with an env schema validated by Zod
- [x] Prisma 7 + Postgres 16+, `PrismaService` (one client), init migration (applied to the app DB; tested on Supabase's 6543 transaction pooler)
- [x] ~~Two DB roles~~: replaced by the append-only trigger on `audit_log` (a simplification noted in the spec; the trigger is tracked under 1.2)
- [x] One response envelope for every route (`ApiResponseInterceptor` + `HttpErrorFilter`), and a request-ID middleware
  - success: `{ success: true, statusCode, data, meta?, requestId }`; lists put the cursor in `meta.nextCursor`
  - error: `{ success: false, statusCode, errorCode, message, details?, requestId }`; `errorCode` values are listed in `src/common/errors.ts`
  - validation errors: 400 `VALIDATION_ERROR` with `details: [{ field, message }]`
  - status codes: 201 create, 200 everything else (no 204, so every response has a body), 202 forgot-password, 302 Google redirects (left unwrapped), 400/401/403/404/409/429/500
- [x] `created_at` + `updated_at` on every table (DB defaults, plus a `touch_updated_at` trigger for raw SQL updates)
- [x] OpenAPI docs (`@nestjs/swagger`): Swagger UI at `/docs`, document at `/docs/json` and `/docs/yaml`, off in production. Request schemas come from the Zod schemas; every response documented as the envelope, errors as `ApiError` with all `errorCode` values
- [x] e2e harness on a real Postgres (`TEST_DATABASE_URL`, a **separate** database reset per run; refuses one that names the app database)

### 1.2 Event log
- [x] Monthly-partitioned `audit_log` table, plus a DEFAULT partition and indexes
- [x] `audit_row()` trigger: secrets redacted, changed-only `before`/`after` on UPDATE
- [x] Prisma extension that sets `app.actor_id`, `app.request_id`, `app.ip` and `app.user_agent` in each write transaction
- [x] `SYSTEM` actor when none is set (scripts, jobs, raw SQL)
- [x] Append-only: UPDATE/DELETE/TRUNCATE refused
- [x] `AuditService.log()` for app events, plus the auth events (login, logout, reset, MFA) mapped automatically
- [x] `audit_maintain()` and a daily job: create future partitions, drop those older than 12 months
- [x] `GET /audit-logs` with filters and cursor paging (`audit.view`)

### 1.3 RBAC
- [x] `PERMISSIONS` constant and `GET /permissions`
- [x] Role model with `isSystem`, `permissions[]` and `dataScope`
- [x] Seed built-in roles (Admin, Manager, Salesperson, Viewer) and the first admin, `npm run seed`
- [x] Roles CRUD: built-in roles locked (403), custom roles editable, a role in use cannot be deleted (409), unknown codes 400
- [x] `POST /roles/:id/clone`
- [x] `@RequirePermission(...)` → `PermissionPolicy`, deny by default (startup reports no unchecked routes)
- [x] `scopeWhere(user)` for OWN / DEPT / DEPT_TREE / ALL
- [x] Last-admin protection (advisory lock + check after the write, in one transaction)

### 1.4 Departments
- [x] Department tree (`parentId` + recursive CTE), CRUD (`department.manage`)
- [x] Moving a department under itself or its own subtree is refused (400)

### 1.5 Users and authentication
- [x] Users CRUD (`user.manage`): create = invite, disable revokes sessions, enable, resend-invite
- [x] System mail via `@nestjs/mail` + Resend (`RESEND_API_KEY`, required in production; written to the log when unset). Idempotency keys stop retries from sending twice
- [x] Invite email with a 72h hashed single-use token
- [x] Accept invite by setting a password, then signed in
- [x] Email/password login (timing-safe, same 401 for every failure, failures logged) and logout
- [x] Google OIDC sign-in, invited or active emails only (404 when not configured)
- [x] Forgot/reset password (1h single-use link, ends every session; unknown emails get the same 202 and no mail)
- [x] Session cookie (httpOnly, Secure, SameSite=Lax), CSRF (cross-site POST → 403), 30m idle / 7d absolute
- [x] Rate limits on auth routes, per IP and per email (11th request/min → 429)
- [x] `GET /me` with role, permissions, data scope and MFA status
- [x] Optional TOTP 2FA: enroll, confirm + recovery codes (single use), verify at login, disable with a code; confirming rotates the session
## Phase 2: Settings, dropdown lists, profile and devices
Spec: [specs/2026-12-18-phase-2-settings-account-design.md](specs/2026-12-18-phase-2-settings-account-design.md) · Plan: [plans/2026-12-18-phase-2-settings-account.md](plans/2026-12-18-phase-2-settings-account.md)

- [x] Company settings: CRM name, logo, company details, timezone (`/settings`; public `/settings/branding`)
- [x] Dropdown lists: Type, Source, Grade, Business type, Country (`/lookups/:list`; 249 ISO countries seeded)
- [x] Profile: view, edit name/phone/avatar, change password (other devices signed out)
- [x] Login history: every sign-in step with IP, device and location (api.country.is, background, cached), 12 months
- [x] Devices: list sessions, sign out one / all others; admins for any user

## Phase 3: Customers
Spec: [specs/2026-12-18-phase-3-customers-design.md](specs/2026-12-18-phase-3-customers-design.md) · Plan: [plans/2026-12-18-phase-3-customers.md](plans/2026-12-18-phase-3-customers.md)

- [x] Customer record with every field of the old CRM; auto codes from a sequence, format in Settings (`/settings/customer-code`, e.g. `CUST-0001`, `TY001335`)
- [x] Contacts (many per customer, one primary)
- [x] Every customer has an owner; transfer (`customer.transfer`), permanent delete, bulk transfer and delete. Public Pool, Recycle Box and stars were removed on 2026-12-22 (migration `20261222000300_remove_pool_recycle_stars`)
- [x] Timeline: system events and notes (note, call, meeting, visit)
- [x] List: trigram search, filters, keyset paging per sort, data scope, separate count; sized for ~1M customers
- [x] CSV import (dry run, all or nothing, 50k rows) and streamed export (both audited)

## Phase 4: Products ✅ (2026-12-21, 26/26 e2e in `test/phase4.e2e-spec.ts`; all 122 e2e + 151 unit pass)
Spec: [specs/2026-12-21-phase-4-products-design.md](specs/2026-12-21-phase-4-products-design.md)

- [x] Product catalog: name, SKU (unique ignoring case), description, active (`product.manage` writes; anyone signed in reads); trigram-indexed search, keyset paging; a product customers have can't be deleted
- [x] Customer ↔ products (many-to-many) with a note: add one or many at once, paged per customer, `GET /customers?productId=` for the customers of a product; changes on the customer timeline
- [x] One image per product in Google Drive: an admin connects one account (`/settings/drive`, `drive.file` scope, refresh token AES-256-GCM); up to 20 MB in JPEG/PNG/WebP/GIF/TIFF/HEIC/AVIF, stored as WebP (sharp, ≤ 2048 px, metadata stripped); served through the API

## Phase 5: Email (configurable providers)
> **ON HOLD:** the provider setup is undecided. SMTP.com only sends, so receiving needs the Gmail API or IMAP. Decide before writing the Phase 5 spec.

- [ ] Provider config per mailbox: **send** via Gmail API or SMTP (e.g. SMTP.com); **receive** via Gmail API or IMAP. Credentials encrypted with AES-256-GCM. *(on hold)*
- [ ] Redis + BullMQ worker
- [ ] Sync: Gmail Pub/Sub, or IMAP polling/IDLE
- [ ] Inbox, Sent, Drafts, Starred, Trash, folders and labels
- [ ] Search (subject, body, attachment names)
- [ ] Compose with Cc/Bcc, signatures, user templates, scheduled send
- [ ] Mail tab on each customer, matched by contact email
- [ ] Sanitized HTML (DOMPurify) and attachments served through the API (audited)

## Phase 6: Files
- [x] Google Drive Shared Drive storage: `PUT /settings/drive/storage` points files at a Shared Drive (the connected account as Content manager), checked by creating the folder there; files are trashed, not deleted (see the Phase 4 spec)
- [ ] File attachments on customers (uses the storage above)

## Later
Follow-ups and reminders, opportunities, approval box, open tracking, WhatsApp, AI features.
