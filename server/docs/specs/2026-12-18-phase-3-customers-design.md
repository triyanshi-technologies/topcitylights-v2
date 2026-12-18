# Phase 3: Customers: Design

Status: approved on 2026-12-18. Updated while planning; §12 lists what changed.
Builds on Phase 1 ([2026-12-18-foundation-design.md](2026-12-18-foundation-design.md)): the envelope, `AppError` codes, the event log, RBAC with `scopeWhere()`. It also builds on Phase 2 ([2026-12-18-phase-2-settings-account-design.md](2026-12-18-phase-2-settings-account-design.md)): `lookup_values`, company settings.

Customers are the core of the CRM. This phase covers:

- the customer record, with every field of the previous CRM (TopCity Light, Supabase);
- configurable auto codes;
- many contacts per customer;
- the Active / Public Pool / Recycle Box states;
- a timeline;
- list and search;
- CSV import and export.

It is sized for about **1 million customers**.

## 1. Decisions

| Topic | Decision |
|---|---|
| Fields | Every field of the old CRM: name, email, phone, fax, website, address, city, state/province, postal code, country, bank name, bank account, source, business type, notes, contact person. Plus Type, Grade, owner and status. |
| Old "status" (Lead / Prospect / Customer) | Merged into the **Type** dropdown. "Lead" is added to Type and is the default. |
| Required fields | Only `name` (company or customer name). Everything else is optional, so quick entry and imports with gaps both work. |
| Customer code | Always generated, never typed or edited, imports included. Prefix, suffix, minimum digits and next number are set in Settings (e.g. `CUST-0001`, `TY001335`). Numbers come from a Postgres sequence: they never repeat and never block concurrent inserts. Gaps after a failed insert are accepted, as in Shopify order numbers. |
| Old data | Not migrated. The tracker's Phase 6 "one-time data migration from Supabase" is dropped. |
| Contacts | Many per customer, at most one primary. Replaces the old single "contact person". |
| Star | A personal favourite per user, not a shared rating. |
| Public Pool | Manual only: release, transfer, claim. No automatic release and no claim limit yet (needs follow-ups, "Later"). |
| Recycle Box | Delete = move to the Recycle Box (restorable). Purged permanently after `recycle_retention_days` (default 30) by a daily job. |
| Timeline | System events (written in the same transaction as the change) plus manual notes: note, call, meeting, visit. |
| Search | `pg_trgm` substring search over code, name, email, phone (also digits only), website, city and contact name, email and phones. No full-text index: it splits emails and codes badly, and there is no long prose yet. Full-text comes with email bodies (Phase 5). |
| Scale | Keyset paging, one index per sort, counts on a separate endpoint, streamed export, imports up to 50,000 rows in one request. No job queue. |
| New dependency | `csv-parse`, for import. Hand-written CSV parsing fails on quoted commas and line breaks. |

## 2. Data model

One migration. Every table has `created_at` + `updated_at` and the `touch_updated_at` trigger.

### 2.1 `number_series` (audited)

| Column | Type | Notes |
|---|---|---|
| `id` | text PK | `customer` (the only row for now; quotations or invoices can get their own later) |
| `prefix` | text | default `CUST-`; 0–10 chars of `A–Z a–z 0–9 - _ / .` |
| `suffix` | text | default `''`; same rule |
| `min_digits` | int | default 4; 1–10. The number is left-padded with zeros to this width and grows past it on its own (`CUST-10000`). |

The counter is the Postgres sequence `customer_code_seq` (bigint, starts at 1), not a column.

### 2.2 `customers` (audited)

| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | |
| `code_number` | bigint, unique, not null | default `nextval('customer_code_seq')` |
| `code` | text, unique, not null | set by the BEFORE INSERT trigger `set_customer_code()`: `prefix ‖ number ‖ suffix`, read from `number_series`, where the number is left-padded with zeros to `min_digits` and never cut (plain `lpad` would truncate `10000` to `1000`). Never changes afterwards. |
| `name` | text, not null | 1–200 chars |
| `type_id`, `source_id`, `grade_id`, `business_type_id` | uuid → `lookup_values`, nullable | `ON DELETE RESTRICT`. The service checks that the id belongs to the right list. `type_id` defaults to the first active Type value by sort order ("Lead" unless an admin reorders the list). |
| `country_code` | text | ISO alpha-2, must exist in the Country list |
| `email`, `phone`, `fax`, `website` | text | |
| `address`, `city`, `state`, `postal_code` | text | |
| `bank_name`, `bank_account` | text | |
| `notes` | text | up to 5,000 chars |
| `owner_id` | uuid → users, nullable | `ON DELETE RESTRICT` (users are disabled, never deleted) |
| `status` | enum `CustomerStatus`: `ACTIVE`, `POOL`, `RECYCLED` | default `ACTIVE`. Not `state`: that is the province column |
| `status_changed_at` | timestamptz | set on every status change; drives the purge |
| `created_by` | uuid → users, nullable | |
| `last_activity_at` | timestamptz, not null | default now, truncated to milliseconds so keyset cursors from JS dates match; bumped by notes, claims and transfers |
| `contacts_text` | text | lower-cased names, emails and phones of the customer's contacts, kept by statement-level triggers on `customer_contacts` |
| `name_key` | text, generated stored | `lower(name)`: the `name` sort |
| `search_text` | text, generated stored | `lower(code ‖ name ‖ email ‖ phone ‖ phone digits ‖ website ‖ city ‖ contacts_text)`, space-separated |

Constraints:

- `CHECK ((status = 'ACTIVE' AND owner_id IS NOT NULL) OR (status = 'POOL' AND owner_id IS NULL) OR status = 'RECYCLED')`. A recycled customer keeps its owner, for restore.

Indexes:

- Sorts: `(status, code_number)`, `(status, name_key, id)`, `(status, last_activity_at DESC, id DESC)`.
- Scope and filters: `(owner_id)`, `(type_id)`, `(source_id)`, `(grade_id)`, `(business_type_id)`, `(country_code)`.
- Search: GIN `search_text extensions.gin_trgm_ops` (needs `CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA extensions`).
- Purge: `(status_changed_at) WHERE status = 'RECYCLED'`.

### 2.3 `customer_contacts` (audited)

| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | |
| `customer_id` | uuid → customers | `ON DELETE CASCADE` |
| `name` | text, not null | 1–200 chars |
| `title`, `email`, `phone`, `mobile` | text | |
| `is_primary` | boolean | default false |

Indexes:

- `(customer_id)`.
- Unique `(customer_id) WHERE is_primary`.
- No search index of its own: contacts are searched through `customers.contacts_text`, so one trigram index answers the whole search.

### 2.4 `customer_stars`

`(user_id, customer_id)` PK, both cascading on delete; `created_at`, `updated_at`. Not audited (personal).

### 2.5 `customer_events` (the timeline)

| Column | Type | Notes |
|---|---|---|
| `id` | bigserial PK | |
| `customer_id` | uuid → customers | `ON DELETE CASCADE` |
| `at` | timestamptz | default now; manual notes may be backdated, never future |
| `actor_id` | uuid → users, nullable | null = system (job) |
| `kind` | enum `CustomerEventKind` | system: `CREATED`, `UPDATED`, `OWNER_CHANGED`, `RELEASED`, `CLAIMED`, `RECYCLED`, `RESTORED`, `IMPORTED`; manual: `NOTE`, `CALL`, `MEETING`, `VISIT` |
| `body` | text | manual notes only, 1–5,000 chars |
| `meta` | jsonb | e.g. `{ changes: [{ field, from, to }] }`, `{ fromOwnerId, toOwnerId }` |

Index: `(customer_id, id DESC)`.

Not audited by trigger, and kept separately from `audit_log`, because the event log drops partitions after 12 months and a customer's history must outlive that.

### 2.6 Other changes

- `company_settings.recycle_retention_days` int, default 30, 1–365.
- Migration data: insert "Lead" into the Type list with `sort_order` -1, so it lists first, **only when the Type list already has values** (an already-seeded database). Use `ON CONFLICT DO NOTHING` on the `(list, lower(name))` index. On an empty database the seed adds it instead; inserting it there would make the seed skip the rest of the list, because the seed only fills empty lists.
- Seed starter list for Type becomes `Lead, Prospect, Customer, Supplier`.

## 3. Statuses, ownership and permissions

No new permissions; the Phase 1 `customer.*` set covers everything.

### 3.1 Visibility

| View | Who sees what |
|---|---|
| Active | `customer.read`, customers in the user's data scope (`scopeWhere()` on `owner_id`) |
| Public Pool | `customer.read`, every POOL customer, whatever the scope |
| Recycle Box | `customer.delete`, RECYCLED customers in scope (the owner is kept) |
| Starred | the user's starred customers that are ACTIVE in scope, or in the pool |

A customer the user can't see answers **404 `CUSTOMER_NOT_FOUND`**, never 403, so nobody can probe which customers exist.

"In scope" means the owner passes `scopeWhere()`. A customer without an owner (in the pool, or recycled from the pool) is in scope only for data scope `ALL`: everyone can read pool customers, but only ALL-scope users can recycle or restore them.

### 3.2 Actions

| Action | Needs | Effect / timeline |
|---|---|---|
| Create | `customer.create` | owner = creator; `ownerId` of another ACTIVE user only with `customer.transfer_pool`. `CREATED` |
| Edit, contacts, notes | `customer.update`, in scope, `ACTIVE` | `UPDATED` / note. Pool and recycled customers are read-only: 409 `INVALID_STATUS` |
| Transfer | `customer.transfer_pool`, in scope, `ACTIVE` | to an ACTIVE user. `OWNER_CHANGED` |
| Release to pool | `customer.transfer_pool`, in scope, `ACTIVE` | owner cleared. `RELEASED` |
| Claim | `customer.update`, customer in `POOL` | caller becomes owner. `CLAIMED` |
| Delete | `customer.delete`, in scope, `ACTIVE` or `POOL` | to Recycle Box. `RECYCLED` |
| Restore | `customer.delete`, in scope, `RECYCLED` | back to `ACTIVE` with its owner, or to `POOL` if it had none or that owner is no longer ACTIVE. `RESTORED` |
| Delete forever | `customer.delete` and data scope `ALL`, customer `RECYCLED` | permanent; also the daily purge |

Every status change is a guarded update: `UPDATE … WHERE id = $1 AND status = <expected>` (plus the scope). Zero rows means another request got there first:

- a claim answers 409 `ALREADY_CLAIMED`;
- the other actions answer 409 `INVALID_STATUS`.

### 3.3 Bulk actions

`POST /customers/bulk` with `{ action: 'transfer' | 'release' | 'recycle' | 'restore', ids: uuid[1..1000], ownerId? }`:

- The permission and checks are the same as for the single action.
- Each action runs as one guarded `UPDATE … RETURNING` (restore: two), plus one multi-row `INSERT` for the timeline rows, in one transaction.
- It returns `{ done, skipped }`. Ids out of scope or in the wrong status count as skipped.

## 4. List, search, counts

### 4.1 `GET /customers`

| Query | Values |
|---|---|
| `view` | `active` (default), `pool`, `recycled`, `starred` |
| `q` | 3–100 chars (a trigram index needs 3) |
| filters | `typeId`, `sourceId`, `gradeId`, `businessTypeId`, `countryCode`, `ownerId`, `createdFrom`, `createdTo` |
| `sort` | `newest` (default, `code_number DESC`), `name` (`name_key, id`), `lastActivity` (`last_activity_at DESC, id DESC`) |
| `cursor`, `limit` | keyset; `limit` 1–100, default 25 |

- **Paging:** keyset, never OFFSET. The cursor is an opaque base64url of `[sortValue, id]`; `meta.nextCursor` is null on the last page.
- **Row shape:** `id, code, name, type{id,name}, grade{id,name}, countryCode, city, owner{id,name} | null, primaryContact{name} | null, starred, status, lastActivityAt, createdAt`.
- **Search:**
  - `q` matches `search_text LIKE '%' ‖ lower(q) ‖ '%'`; contacts are part of `search_text`. A phone-looking `q` also matches its digits only. `%`, `_` and `\` in `q` are escaped (Prisma's `contains` does not escape them).
  - Results keep the chosen sort; there is no relevance ranking.
- **List queries:** the Prisma query API. The generated columns `search_text` and `name_key` make search and the name keyset plain column filters, so `scopeWhere()` composes as everywhere else.

### 4.2 `GET /customers/count`

Same filters as the list, returns `{ count }`. Lists never carry a total: an exact count over a million rows on every page is wasted work.

### 4.3 `GET /customers/:id`

The full record, its contacts (primary first), `starred`, and the owner's name.

## 5. Timeline, contacts, stars

### 5.1 Timeline

- **System events** are written by the service in the same transaction as the change.
- **`UPDATED` meta** lists each changed field with `from` and `to`. `bank_account` values are masked (`••••` + last 4); the full values stay only in the admin event log.
- **Contact changes** are `UPDATED` events with `meta.contact` (`added`, `changed`, `removed` and the contact's name).
- **Reading:** `GET /customers/:id/events?cursor&limit`, newest first, keyset on `id`. Needs `customer.read` and the customer visible.
- **Adding a note:** `POST /customers/:id/notes` with `{ kind: NOTE|CALL|MEETING|VISIT, body, at? }`, needs `customer.update`. It bumps `last_activity_at`.
- **Editing a note:** `PATCH` and `DELETE /customers/:id/notes/:eventId` are for the note's author only. Others get 403 `FORBIDDEN`; system events get 404 `NOTE_NOT_FOUND`.

### 5.2 Contacts

- **Routes:** `GET|POST /customers/:id/contacts`, `PATCH|DELETE /customers/:id/contacts/:contactId`. All need `customer.update`, except GET, which needs `customer.read`.
- **Primary contact:**
  - The first contact becomes primary.
  - `isPrimary: true` unsets the previous primary in the same transaction.
  - Deleting the primary promotes the oldest remaining contact.
- **Validation:** `email` is a valid email when set; phone fields use the profile's phone rule.

### 5.3 Stars

`PUT` and `DELETE /customers/:id/star` are idempotent and return `{ starred }`. Only visible customers can be starred.

## 6. Customer code settings

- **`GET /settings/customer-code`** (`settings.manage`) returns `{ prefix, suffix, minDigits, nextNumber, preview }`.
  - `nextNumber` is read from the sequence: `last_value + 1`, or `last_value` when `is_called` is false.
  - `preview` is the code the next customer will get.
- **`PATCH /settings/customer-code`** (`settings.manage`) changes the fields above.
  - `nextNumber` below the current next number → 400 `NEXT_NUMBER_TOO_LOW`. Otherwise `setval('customer_code_seq', nextNumber, false)`.
  - The `number_series` row change is audited by its trigger. A `nextNumber` change also logs `settings.customer_code.next_number_changed` `{ from, to }`, because a sequence has no trigger.
- **Effect on existing codes:** changes apply to customers created afterwards; existing codes never change. Numbers only rise, so codes stay unique across prefix changes.

## 7. CSV import and export

### 7.1 Import: `POST /customers/import` (`customer.import`)

- **Upload:** multipart field `file`, a CSV of at most 10 MB and 50,000 data rows, UTF-8 with or without a BOM.
- **`?dryRun=true`:** validates every row and returns `{ rows, valid, errors: [{ row, field, message }] }` without writing. `row` is the spreadsheet row (the header is row 1); `field` is the CSV column.
- **Real import:** all or nothing.
  - If any row is invalid → 400 `IMPORT_INVALID` with the same errors (first 500) as `details`. `ErrorDetail` gains an optional `row`.
  - Otherwise every row is inserted in one transaction, in batches of 1,000.
  - It returns `{ imported }`.
- **Columns:** headers are matched case-insensitively. Unknown columns are ignored, including `code` (imports always get new codes), and `name` is required.

| Column | Aliases | Rule |
|---|---|---|
| `name` | `company` | required; when a file has both, `name` wins and `company` fills only empty names |
| `email`, `phone`, `fax`, `website`, `address`, `city`, `postal_code`, `bank_name`, `bank_account`, `notes` | | as in the API |
| `state` | `province` | |
| `country` | | ISO code or English name from the Country list |
| `type` | `status` | name of an active Type value |
| `source`, `grade`, `business_type` | | name of an active value of that list |
| `contact_name`, `contact_email`, `contact_phone` | `contact_person_name`, `…_email`, `…_phone` | create the primary contact when `contact_name` is set |
| `owner_email` | | an ACTIVE user; needs `customer.transfer_pool` unless it is the importer |

- **What gets written:**
  - Codes come from the sequence in file order.
  - Each customer gets an `IMPORTED` timeline event.
  - One `customer.imported` event goes to the event log: `{ rows, fileName }`.
  - The row-level audit trigger also records each insert.
- **Parsing:** `csv-parse` (`columns`, `bom`, `trim`, `skip_empty_lines`).
- **Upload handling:** multer comes with `@nestjs/platform-express` and holds the file in memory under the 10 MB limit.

### 7.2 Export: `GET /customers/export` (`customer.export`)

- **Filters:** the same as the list; data scope applies.
- **Streaming:** the response is streamed as `text/csv` with a download filename, a raw response outside the envelope. Rows are read in keyset batches of 1,000, so memory stays flat at any size.
- **Columns:** `code`, then the import columns, `owner_email`, `created_at`. An export re-imports unchanged, apart from new codes.
- **CSV injection guard:** a cell that starts with `=`, `+`, `-`, `@`, tab or CR gets a leading `'`.
- **Logging:** each export logs `customer.exported` `{ filters, rows }`.

## 8. Daily purge job

At 03:30, permanently delete customers with `status = 'RECYCLED' AND status_changed_at < now() - recycle_retention_days`. It deletes in batches of 1,000 until none are left. Contacts, events and stars cascade; the audit trigger records each delete as SYSTEM.

## 9. New error codes and event-log actions

- **Error codes:**
  - 404: `CUSTOMER_NOT_FOUND`, `CONTACT_NOT_FOUND`, `NOTE_NOT_FOUND`.
  - 409: `ALREADY_CLAIMED`, `INVALID_STATUS`.
  - 400: `NEXT_NUMBER_TOO_LOW`, `IMPORT_INVALID`.
  - 413: `PAYLOAD_TOO_LARGE` (an upload over 10 MB).
  - A lookup id from the wrong list reuses `INVALID_REFERENCE`.
- **Event-log actions:** `customer.imported`, `customer.exported`, `settings.customer_code.next_number_changed`. Row changes to customers, contacts and `number_series` are logged by the trigger.

## 10. Testing

- **Unit tests:**
  - code formatting and preview;
  - CSV header and alias mapping, and row validation;
  - cursor encode and decode;
  - export cell escaping;
  - the `UPDATED` diff, including the bank-account mask.
- **e2e tests** (`test/phase3.e2e-spec.ts`):
  - **Codes:** 20 parallel creates give 20 unique, increasing codes; a prefix change applies to new customers only; a `nextNumber` below the current one → 400.
  - **Scope and visibility:** a salesperson lists only their own customers plus the pool; another user's customer → 404.
  - **Statuses:**
    - Two parallel claims → one 200, one 409 `ALREADY_CLAIMED`.
    - Transfer and release write their timeline entries.
    - Editing a pool customer → 409.
    - Recycle then restore works.
    - The purge job deletes only what is past retention.
  - **Bulk:** transfer with some ids out of scope → correct `done` / `skipped`.
  - **Search and paging:**
    - Search finds a customer by partial code, by phone fragment and by contact email.
    - Keyset paging across 3 pages has no duplicates and no gaps.
    - Filters combine with search.
  - **Contacts:** primary rules (first, switch, delete).
  - **Timeline:** notes are editable by their author only; system events can't be edited.
  - **Import:** a dry run reports row errors; a file with one bad row imports nothing; a good file imports, with codes and contacts; the old CRM's sample CSV imports.
  - **Export:** it streams CSV in scope, re-imports cleanly, and applies the injection guard.
- **Scale check (by hand, not in CI):** `scripts/perf-customers.mjs` fills the **test** database with synthetic customers (1M where the database has room; a 500 MB free tier fits about 200k) and 1.5 contacts each. It prints `EXPLAIN ANALYZE` for the list per sort, search, filters and count. Target: under 100 ms per page and under 300 ms for count.

## 11. Out of scope

- Products on customers (Phase 4).
- The mail tab (Phase 5).
- Follow-ups, reminders, automatic pool rules and claim limits (Later).
- Duplicate detection.
- Custom fields.
- Full-text search.
- Background import and export jobs (revisit above a few million customers).

## 12. Changes made while planning

- The lifecycle column is `status` (`CustomerStatus`), not `state`, which is the province column. The error code is `INVALID_STATUS`.
- Contact search goes through `customers.contacts_text` (statement-level triggers on `customer_contacts`), included in `search_text`. An `OR EXISTS` over contacts can't use the customers' trigram index at a million rows.
- List queries use the Prisma query API on generated columns (`search_text`, `name_key`) instead of `$queryRaw`.
- `number_series`'s key column is `id`, so the audit trigger records an entity id.
- The code trigger pads without cutting: `lpad` truncates numbers longer than the width.
- `last_activity_at` defaults to `date_trunc('milliseconds', now())`, so keyset cursors built from JS dates match exactly.
- `audit_row()` leaves out the derived columns (`search_text`, `name_key`, `contacts_text`) and treats `last_activity_at` as noise, like `updated_at`.
- `q` needs 3 characters, the shortest string a trigram index can use.
- Delete forever works on Recycle Box customers only.
- Import errors are `{ row, field, message }`, and `ErrorDetail` gains `row`. Uploads over 10 MB answer 413 `PAYLOAD_TOO_LARGE`.
