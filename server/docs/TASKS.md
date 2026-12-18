# TopCity CRM Backend: Task Tracker

A task is ticked `[x]` only after it is implemented **and** its tests pass.
Each sub-project gets its own spec in `docs/specs/` before any work on it starts.

Stack: NestJS 12 (Express), Prisma, PostgreSQL 16, Zod, Vitest. Single company, no SaaS.

---

## Phase 1: Foundation: Auth, RBAC, Event Log
Spec: [specs/2026-12-18-foundation-design.md](specs/2026-12-18-foundation-design.md)

### 1.1 Setup
- [ ] `@nestjs/config` with an env schema validated by Zod
- [ ] Prisma + Postgres 16, `PrismaService` (one client), `citext` and `ltree` extensions
- [ ] Two DB roles: owner (migrations) and app (runtime, least privilege)
- [ ] Global error shape `{ statusCode, message, errorCode, requestId }` and a request-ID middleware
- [ ] Testcontainers e2e harness (real migrations on Postgres 16)

### 1.2 Event log
- [ ] Monthly-partitioned `audit_log` table, plus a DEFAULT partition and indexes
- [ ] `audit_row()` trigger with secret columns removed and changed-only `after` on UPDATE
- [ ] Prisma extension that sets `app.actor_id`, `app.request_id`, `app.ip` and `app.user_agent` in each write transaction
- [ ] `SYSTEM` actor when none is set (scripts, jobs, raw SQL)
- [ ] App role limited to INSERT/SELECT on `audit_log` (verified by test)
- [ ] `AuditService.log()` for app events
- [ ] `audit_maintain()` and a daily job: create future partitions, drop those older than 12 months
- [ ] `GET /audit-logs` with filters and cursor paging (`audit.view`)

### 1.3 RBAC
- [ ] `PERMISSIONS` constant and `GET /permissions`
- [ ] Role model with `isSystem`, `permissions[]` and `dataScope`
- [ ] Seed built-in roles: Admin, Manager, Salesperson, Viewer
- [ ] Roles CRUD: built-in roles locked (403), custom roles editable, a role in use cannot be deleted (409)
- [ ] `POST /roles/:id/clone`
- [ ] `@Can(PermissionPolicy, '<code>')` policy, deny by default
- [ ] `scopeWhere(user)` for OWN / DEPT / DEPT_TREE / ALL
- [ ] Last-Admin protection (in a transaction)

### 1.4 Departments
- [ ] Department tree with an `ltree` path, CRUD (`department.manage`)
- [ ] Moving a department re-paths its whole subtree in one statement

### 1.5 Users and authentication
- [ ] Users CRUD (`user.manage`): create = invite, disable/enable revokes sessions
- [ ] System mail via `@nestjs/mail` (SMTP from env)
- [ ] Invite email with a 72h hashed token, and resend-invite
- [ ] Accept invite by setting a password
- [ ] Email/password login (timing-safe) and logout
- [ ] Google OIDC sign-in, invited or active emails only
- [ ] Forgot/reset password (1h token, revokes sessions)
- [ ] Session cookie (httpOnly, Secure, SameSite=Lax), CSRF, idle timeout
- [ ] Rate limits on login, forgot-password and invite-accept
- [ ] `GET /me` with role, permissions and data scope
- [ ] Optional TOTP 2FA

---

## Phase 2: Settings and dropdown lists
- [ ] Company settings
- [ ] Dropdown lists: Type, Source, Grade, Business type, Country

## Phase 3: Customers
- [ ] Customer model with auto code (e.g. TY001335), all JoinF fields, star
- [ ] Contacts (many per customer)
- [ ] States: Active, Public Pool, Recycle Box, and transfers
- [ ] Timeline events
- [ ] List with search (pg_trgm and full-text), filters, cursor paging, and data scope
- [ ] CSV import and export (audited)

## Phase 4: Products
- [ ] Product catalog (`product.manage`)
- [ ] Customer ↔ products (many-to-many)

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

## Phase 6: Files and migration
- [ ] Google Drive Shared Drive storage
- [ ] One-time data migration from Supabase

## Later
Follow-ups and reminders, opportunities, approval box, open tracking, WhatsApp, AI features.
