# Phase 2: Settings, Dropdown Lists, Profile and Devices: Design

Status: approved in brainstorming on 2026-12-18; awaiting spec review.
Builds on Phase 1 ([2026-12-18-foundation-design.md](2026-12-18-foundation-design.md)): envelope, `AppError` codes, event log, RBAC, sessions.

Two parts, built in this order:

- **2A:** company settings and the dropdown lists that customers use (Phase 3).
- **2B:** the user's own profile, login history with location, and devices with remote sign-out.

## 1. Decisions

| Topic | Decision |
|---|---|
| Dropdown lists | One generic `lookup_values` table for Type, Source, Grade, Business type and Country. Each value has a name, an optional code, active on/off and a sort order. |
| Country list | Seeded with the ISO 3166-1 countries (code + English name). Admins can edit it like the other lists. |
| Company settings | Branding (as in the old product) plus company details: legal name, address, contact, tax number, currency and timezone. Logo is a URL until file storage arrives. |
| Profile | Users edit their own name, phone and avatar URL, and change their password. Email, role and department stay admin-only. |
| Login history | Every sign-in step is recorded with IP, location and device. The user and admins (`user.manage`) can see it. Kept 12 months. |
| Location | Looked up from `https://api.country.is` in the background after the record is written, with a 3 s timeout and a 24 h per-IP cache. It never delays or fails a sign-in. |
| Devices | The existing `sessions` rows. Users can sign out any of their devices, and admins can do the same for any user. |
| Device names | Parsed from the user-agent by a small built-in parser, with no new dependency. The raw user-agent is kept. |

## 2. Data model

All tables have `created_at` and `updated_at` (Phase 1 rule). Tables marked *audited* get the `audit_row()` trigger, so every change reaches the event log with its actor.

### 2.1 `company_settings` (audited)

- **One row only:** `id int PRIMARY KEY CHECK (id = 1)`. It is created by the migration with the defaults below.

| Field | Type | Default / rule |
|---|---|---|
| `crm_name` | text | `TopCity Light CRM`; 1 to 100 chars |
| `logo_url` | text null | `https` URL, ≤ 2048 |
| `primary_color` / `secondary_color` | text | `#334155` / `#ffffff`; `#rrggbb` |
| `font_family` | text | `Inter`; one of the 10 fonts the old product offered |
| `font_size` | text | `16px`; `12px` to `24px` |
| `legal_name` | text null | ≤ 200 |
| `address`, `city`, `state`, `postal_code` | text null | ≤ 255 / 100 / 100 / 20 |
| `country_code` | text null | ISO 3166-1 alpha-2 |
| `phone`, `email`, `website` | text null | ≤ 30 / email / `http(s)` URL |
| `tax_id` | text null | ≤ 50 (GST, VAT, ...) |
| `currency` | text | `INR`; an ISO 4217 code from `Intl.supportedValuesOf('currency')` |
| `timezone` | text | `Asia/Kolkata`; an IANA zone from `Intl.supportedValuesOf('timeZone')` |

### 2.2 `lookup_values` (audited)

| Column | Type | Notes |
|---|---|---|
| `id` | uuid | |
| `list` | enum `LookupList` | `TYPE`, `SOURCE`, `GRADE`, `BUSINESS_TYPE`, `COUNTRY` |
| `name` | text | trimmed, 1 to 100 chars |
| `code` | text null | ≤ 20; ISO alpha-2 for countries |
| `is_active` | bool | default true |
| `sort_order` | int | default 0 |

- **Uniqueness:** `UNIQUE (list, lower(name))`, and `UNIQUE (list, code)` where `code` is not null. Both are raw-SQL indexes in the migration.
- **Seed:** `npm run seed` (idempotent) inserts missing values and never overwrites an admin's edits. Country codes come from a static ISO alpha-2 list in code, with English names from `Intl.DisplayNames`. Starter values the admin can change:
  - TYPE: Customer, Prospect, Supplier
  - SOURCE: Website, Referral, Exhibition, Cold call
  - GRADE: A, B, C
  - BUSINESS_TYPE: Retailer, Wholesaler, Distributor, Manufacturer
- **Deleting a value:** customers (Phase 3) will point at values with `ON DELETE RESTRICT`. Deleting a value in use then returns 409 `IN_USE` (Phase 1's 23503 mapping). Deactivating is how a value is retired. An inactive value stays valid on existing records and disappears from pickers.

### 2.3 `users`: new columns

`phone text null` (≤ 30) and `avatar_url text null` (`https` URL). Both are audited by the existing trigger.

### 2.4 `login_events`

| Column | Type | Notes |
|---|---|---|
| `id` | bigint identity | |
| `user_id` | uuid FK → users, cascade | |
| `at` | timestamptz | default now() |
| `success` | bool | |
| `method` | text | `password`, `oidc:google`, `invite`, `totp`, `recovery-code` |
| `mfa_pending` | bool | the password was right and a 2FA code is still due |
| `failure_reason` | text null | `wrong_password`, `disabled`, `mfa_failed`, `mfa_locked` |
| `ip` | inet null | |
| `user_agent` | text null | raw, ≤ 512 |
| `browser`, `os` | text null | e.g. `Chrome 131`, `Windows 11` |
| `device_type` | text | `desktop`, `mobile`, `tablet`, `bot`, `unknown` |
| `location_status` | enum | `PENDING`, `RESOLVED`, `UNKNOWN` |
| `country_code`, `region`, `city` | text null | |

- **Index:** `(user_id, at DESC)`.
- **Not append-only:** the location columns are filled in after the insert.
- **Retention:** the daily job deletes rows with `at < now() - 12 months`. The volume is small, so no partitions.

### 2.5 `ip_locations` (lookup cache)

`ip inet PRIMARY KEY`, `status` (`RESOLVED` | `UNKNOWN`), `country_code`, `region`, `city`, `fetched_at`. An entry is reused while `fetched_at > now() - 24h`.

### 2.6 Devices

These are the existing `sessions` rows, whose `metadata` already holds `ip` and `userAgent` from Phase 1. The location shown for a device comes from `ip_locations` by IP. Sessions are not linked to `login_events`, because session ids change on 2FA and rotation.

## 3. API

Everything is in the Phase 1 envelope and appears in `/docs`. `:list` in a path is one of `type`, `source`, `grade`, `business-type` or `country`; anything else returns 404 `LOOKUP_NOT_FOUND`.

### 3.1 Settings

| Route | Access | Notes |
|---|---|---|
| `GET /settings/branding` | **public** | crmName, logoUrl, colours, font: for the login page |
| `GET /settings` | signed in | all fields |
| `PATCH /settings` | `settings.manage` | partial; validated as in §2.1 |

### 3.2 Dropdown lists

| Route | Access | Notes |
|---|---|---|
| `GET /lookups/:list` | signed in | active values, ordered by `sort_order` then `name`. `?all=true` also returns inactive ones and needs `settings.manage`. |
| `POST /lookups/:list` | `settings.manage` | `{ name, code?, sortOrder? }` → 201; duplicate name or code → 409 `ALREADY_EXISTS` |
| `PATCH /lookups/:list/:id` | `settings.manage` | `{ name?, code?, sortOrder?, isActive? }`; the id must belong to `:list` |
| `DELETE /lookups/:list/:id` | `settings.manage` | 409 `IN_USE` when referenced |

### 3.3 Profile and devices (the signed-in user)

| Route | Notes |
|---|---|
| `GET /me` | Phase 1 fields + `phone`, `avatarUrl`, `department { id, name }`, `lastLogin { at, ip, location, browser, os }`: the previous completed sign-in, i.e. the second-newest `login_events` row with `success = true AND mfa_pending = false` (the newest is this one); `null` on a first sign-in |
| `PATCH /me` | `{ name?, phone?, avatarUrl? }` |
| `POST /me/password` | `{ currentPassword, newPassword }` (newPassword follows the Phase 1 rule). Wrong current password → 400 `INVALID_CURRENT_PASSWORD`. No password yet (Google-only) → 400 `PASSWORD_NOT_SET`: use forgot-password. On success, every **other** session is revoked and this one is kept. |
| `GET /me/logins` | cursor-paged, newest first: `{ at, success, method, failureReason, ip, browser, os, deviceType, location }` |
| `GET /me/sessions` | `{ id, createdAt, lastActiveAt, ip, browser, os, deviceType, location, current }`, current first, then by last activity |
| `DELETE /me/sessions/:id` | revokes one; an id that isn't the user's → 404 `SESSION_NOT_FOUND`. Revoking the current one signs this browser out. |
| `DELETE /me/sessions` | revokes all **other** sessions; returns `{ revoked: n }` |

`location` everywhere is `{ status, countryCode, country, region, city }`. `country` is the English name from `Intl.DisplayNames`.

### 3.4 Admin (`user.manage`)

`GET /users/:id/logins`, `GET /users/:id/sessions`, `DELETE /users/:id/sessions/:sessionId`, `DELETE /users/:id/sessions` (all of them). An unknown user returns 404 `USER_NOT_FOUND`.

### 3.5 New error codes

`INVALID_CURRENT_PASSWORD`, `PASSWORD_NOT_SET`, `SESSION_NOT_FOUND`, `LOOKUP_NOT_FOUND`.

### 3.6 New event-log actions

| Action | Meta |
|---|---|
| `user.profile_updated` | the trigger also records the changed fields |
| `user.password_changed` | `{ revokedSessions }` |
| `session.revoked` | `{ sessionId, by: 'self' \| 'admin', all?: true, count }` |

Settings and dropdown changes need no app code: the trigger logs them.

## 4. Login tracking

### 4.1 Writing the rows

A `LoginHistoryListener` subscribes to `AuthenticationEvents`, like the Phase 1 audit listener. The events fire inside the request, so IP and user-agent come from `RequestContext`.

| Source | Row |
|---|---|
| `sign-in` | success; `method` from the event (password, `oidc:google`, invite); `mfa_pending = (mfa === 'pending')` |
| `mfa-verified` | success; method `totp` or `recovery-code` |
| `mfa-failed` | failure; `mfa_failed`, or `mfa_locked` when `locked` |
| `AuthController.login`, wrong password or disabled account | failure, written directly. Only when the email belongs to an existing user: unknown emails stay in the event log only, so anonymous traffic can't fill this table. |

A failure to write a login row is logged and never breaks the sign-in.

### 4.2 Device parsing

`parseUserAgent(ua) → { browser, os, deviceType }` is a pure function of about 30 lines:

- **Browsers:** Edge, Opera, Samsung Internet, Chrome, Firefox, Safari.
- **OSes:** Windows 10/11, macOS, iOS, iPadOS, Android, Linux, ChromeOS.
- **Device type:** mobile, tablet or desktop, plus bots by keyword.

Anything it doesn't recognise becomes `unknown`; the raw user-agent is kept.

### 4.3 Location (`GeoIpService`)

Called after the row is inserted and not awaited by the request:

1. **No IP, or a private/reserved IP:** `UNKNOWN`, with no call. The check uses a `net.BlockList` of loopback, RFC 1918, CGNAT, link-local, IPv6 ULA, and `::1`.
2. **Fresh `ip_locations` entry:** its values are copied to the row.
3. **Otherwise:** `fetch('https://api.country.is/' + ip + '?fields=city,subdivision', { signal: AbortSignal.timeout(3000) })`.

| Response | Row status | Cache |
|---|---|---|
| 200 | `RESOLVED`, with `country`, `subdivision` and `city` stored | upserted |
| 404 | `UNKNOWN` | upserted as `UNKNOWN` (24 h) |
| timeout, network error, other status | `UNKNOWN` | none |

The last case is also logged as a warning (IP not logged). The service never throws to its caller.

- **Config:** `GEOIP_ENABLED` (boolean, default `true`). When it is false, every row is `UNKNOWN` and no call is made; tests use this.
- **Privacy:** user IP addresses are sent to api.country.is, a third party. This was accepted for this feature.

### 4.4 Daily job

Added to Phase 1's 03:00 audit job:

- Delete `login_events` older than 12 months.
- Mark `PENDING` rows older than 1 hour as `UNKNOWN` (for example, after a restart mid-lookup).
- Delete `ip_locations` entries older than 7 days.

## 5. Testing

**Unit tests:**

- `parseUserAgent`: a table of real user-agent strings for Chrome on Windows 11, Safari on iPhone, Samsung on Android, Edge, Firefox on Linux, Googlebot and an empty string.
- `GeoIpService` with `fetch` mocked:
  - private IP: no fetch
  - fresh cache hit: no fetch
  - 200: resolved, then cached
  - 404: unknown, then cached
  - timeout: unknown, not cached
  - disabled: no fetch
- Settings schema: bad colour, currency, timezone and URL.
- Lookup service: list slug mapping, and an id from another list → 404.

**e2e tests** (real Postgres; `GeoIpService`'s fetch replaced by a fake, so tests make no external calls):

- **Settings:** public branding without a cookie; `PATCH /settings` → 403 for a Salesperson and 200 for Admin; the change is in `audit_log` with its actor.
- **Dropdown lists:** the seeded country list contains `IN`; create; duplicate "retail" vs "Retail" → 409; a deactivated value is hidden, and shown with `?all=true`; `?all=true` → 403 without `settings.manage`.
- **Profile:**
  - `PATCH /me` updates the profile and writes `user.profile_updated`.
  - Changing the password with a wrong current password → 400.
  - A correct change keeps the current session and kills a second session.
- **Logins:**
  - A password login writes a `login_events` row with the parsed device and the fake location.
  - A wrong password writes a failed row.
  - An unknown email writes no row.
- **Devices:**
  - `GET /me/sessions` marks `current`.
  - Revoking the other device makes its cookie return 401.
  - Revoking all others leaves the current session working.
  - Admin revokes a user's session; a Salesperson gets 403 on the admin routes.
- **Retention:** a login row dated 13 months ago is deleted by the job, and one dated 11 months ago stays.

## 6. Out of scope

- **Logo file upload:** comes with Google Drive storage. Phase 2 stores a URL.
- **Per-user preferences** (language, theme).
- **Alerts on a sign-in from a new device or country:** a good follow-up once login history exists.
- **Translations of dropdown values.**
