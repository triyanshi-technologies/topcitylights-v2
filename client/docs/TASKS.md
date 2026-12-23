# TopCity CRM Frontend: Task Tracker

A task is ticked `[x]` only after it is built **and** checked: typecheck, lint, tests, build, and a look in the browser (desktop + mobile, English + 中文).
`[~]` = built and passing typecheck/lint/tests/build, browser check still to do.

Design: [mail-customer-menu-design.md](../mail-customer-menu-design.md) (layout, 45px top bar, 4px radius, 32px controls). Colors: `src/index.css` (dark slate `#263040` top bar and side menu, neutral off-white page, white panels, one calm blue for actions, six muted tones in `src/lib/tone.ts`). Light theme only.

Stack: React 19, Vite 8, TypeScript 6, Tailwind 4, shadcn/ui (Radix, Nova), React Router 8, TanStack Query 5, TanStack Table, React Hook Form + Zod, i18next (English / 简体中文), sonner, Vitest.
API: the NestJS server in `../server` (proxied at `/api` in dev). Old app for reference: `D:\Vraj\TopCity Light(vercel)`.

**Text:** headings (keys ending in `title`) and subheadings (keys ending in `description`) never end with `.` or `。`; `src/i18n/locales.test.ts` enforces it, and that every English key exists in Chinese.

**State:** server data lives in TanStack Query; language in i18next; filters and paging in the URL. No Zustand/Redux unless a real shared client state appears.

---

## Task 1: Foundation
- [x] Path alias `@/`, Vite `/api` proxy to the server
- [x] shadcn/ui init (Radix, Nova, lucide), base components added
- [x] Theme: dark slate bars on a light neutral page, white outlined inputs, 4px radius, Chinese font stack; dark mode removed
- [x] i18n: English + Simplified Chinese, type-safe keys, saved choice, `<html lang>` updates
- [x] API client: response envelope, `ApiError`, translated message for every server `errorCode`
- [x] Global error handling: toast on failed mutations / background refetches, no retry on 4xx, route error boundaries (full page + inside the shell, request ID shown)
- [x] 404 page
- [x] Responsive app shell: 45px navy top bar (brand, language, user menu), side menu below it (icon-collapsible with a bottom collapse bar on desktop, sheet on mobile)
- [x] Typecheck, lint, production build pass
- [x] Browser check (desktop + mobile, both languages): sign-in, forgot password, 404, top bar, collapsible menu, mobile menu sheet

## Task 2: Authentication
- [x] Sign-in page: email/password, Google (`?error=google` handled), split layout with brand panel, language switch
- [~] Two-factor step `/login/verify`: 6-digit code (auto-submits), recovery code fallback; works after Google sign-in too. Browser: shares the code box checked in Task 3; the sign-in step itself not yet run
- [~] Forgot password (same answer for unknown emails), reset password `/reset-password?token=`, accept invite `/accept-invite?token=` (signs in). Browser: forgot-password page checked; reset and invite need emailed tokens
- [x] Current user from `/me`; `RequireAuth` guard; any 401 from any request sends to sign-in and back to the same page (safe redirects only)
- [~] Permission helper `useCan()`; nav items take an optional `permission` (no nav item uses a permission yet, so nothing to see in the browser)
- [~] User menu in the top bar: name, email, role, sign out (clears all cached data). Browser: menu checked in both languages; Sign out not clicked yet
- [x] API checked through the dev proxy: error codes, CSRF origin check, Google redirect, deep links
- [x] Unit test: redirect safety and avatar initials (`npm test`)
- [x] Browser check, incl. a real sign-in with the test account
- [x] Profile and security links in the user menu

## Task 3: Profile and security
- [x] Profile `/profile`: name, phone, avatar link (the server stores a URL; no upload yet), last sign-in
- [~] Change password (other devices signed out; Google-only accounts are sent to forgot-password). Browser: mismatch and wrong current password checked; a successful change not run (it would change the test account's password)
- [x] Two-factor: enroll (QR + manual key), confirm, recovery codes (copy / download, shown once), turn off with a code
- [~] Devices (sessions): list, sign out one / all others. Browser: list and confirm dialog checked; nothing revoked (the other session was the tester's own browser)
- [x] Login history: result, method, device, location; cursor-paged ("Load more" not seen yet: fewer than 20 rows)

## Task 4: Customers list
- [x] Table `/customers` with search (3+ characters, debounced), filters (type, source, grade, business type, country, owner, created dates), sort, numbered pages with rows per page, sort and filter from the column titles, whole row opens the customer, total count; all state in the URL
- [x] Mobile card layout
- [x] Rows open the customer page
- [x] Bulk actions: transfer, delete (permanent), offered per permission, with done / skipped counts
- [x] Public Pool, Recycle Box and stars removed (client and server, 2026-12-22): every customer has an owner, delete is permanent
- [ ] Owner filter and Transfer for users without `user.manage`: needs a server endpoint that lists users for pickers (`GET /users` is admin-only)

## Task 5: Customer detail
- [x] Create and edit in a dialog: every field in sections, dropdown lists, searchable country, owner on create (admins); Type starts at the first value ("Lead"); server field errors shown on the fields
- [x] Page `/customers/:id`: overview, contacts (add, edit, one primary, remove; the oldest takes over as primary)
- [x] Timeline: system events and field changes in words (dropdown names, not ids), notes (note, call, meeting, visit; backdating allowed), authors edit and delete their own notes
- [x] Products linked to the customer: add several from a searchable picker with a note, edit the note, remove
- [x] Actions: edit, transfer, delete (permanent, after a warning)

## Task 6: Customer import / export
- [x] CSV import: dry run first, row errors by spreadsheet row and column, all or nothing; template download
- [x] CSV export of the current search and filters

## Task 7: Products
- [x] Catalog `/products`: search (name or SKU), Active / Inactive / All, numbered pages with rows per page, sort from the column titles (image, name, description, SKU, last modified), all in the URL; create, edit (duplicate SKU shown on the field), make inactive, delete
- [x] Product image upload (Google Drive) on `/products/:id`: upload, replace, remove; "Drive not connected" answered with a link to Settings
- [~] Customers of a product on `/products/:id`. Browser: empty state only (a test customer would use up a customer code)

## Task 8: Settings
- [x] Company settings `/settings/company`: CRM name (top bar updates at once), logo link, details, country, timezone (with UTC offsets)
- [x] Dropdown lists `/settings/lists`: add, edit, activate / deactivate, delete, search (starts-with and code first). Not seen in the browser: deleting a value in use, which offers "Make inactive" (no customer uses one yet)
- [x] Customer code format `/settings/customer-code`: live preview, next number can only go up
- [x] Google Drive connection `/settings/drive`: connect, result messages (a failed connect says why: Drive API off, Drive box unticked, expired code), disconnect
- [~] Shared Drive storage: Shared Drive link, back to My Drive. Browser: not run (needs a Shared Drive)

## Task 9: Users and roles
- [x] Users `/team/users`: search, status filter, edit, disable / enable (not yourself), devices and sign-ins per user (your own keeps this browser signed in). Not run in the browser: sending an invitation, resend, disable and enable (you are the only user, and users can't be deleted); the invite form and its validation were checked
- [x] Roles `/team/roles`: list, view built-in (read-only, no badge), create, edit permissions and data scope, clone, delete (blocked while users have it)
- [x] Departments removed (client and server, 2026-12-22)

## Task 10: Audit log
- [x] `/audit`: filter by action, record type, user and dates (in the URL); each entry reads as a sentence ("Admin changed Role \"Manager\""); opening it shows the changed fields with plain labels and names instead of ids; IP and ids under "Technical details"; numbered pages

## Task 11: Dashboard
- [x] Last 30 days at a glance: need follow-up, follow-ups, new customers (with the change from the 30 days before), my customers; both trends; customers by type; who waits longest for a follow-up; recently active customers; recent changes (audit.view). New customer opens here. Each part shown only with its permission

## Task 12: Mail
Covers the server's Phase 5 list on sample data (`src/lib/mail-sample.ts`); nothing is sent until that API exists.
- [x] `/mail`: Inbox, Sent, Drafts, Starred, Trash, Outbox, own folders and labels, contacts, account and salesperson pickers, sort, page numbers; all in the URL
- [x] Search: subject, body, attachment names; filters
- [x] Read, star, label, move, trash, delete for good; bulk actions
- [x] Compose: Cc/Bcc, reply, reply all, forward, own signature and templates, drafts, attachments, scheduled send
- [x] Mail tab on each customer, matched by contact email
- [x] HTML mail: DOMPurify, a frame without scripts, remote images blocked until asked for
- [ ] Connect to the mail API: replace the store in `src/lib/mail.ts`; attachments served through the API
- [ ] Provider setup per mailbox (server decision on hold)

## Task 13: Reports
- [x] `/reports`: Overview, Customers, Team, Products over a period (presets or own dates) and for one owner, in the URL; compared with the period before, the same period last year or any dates of your own (tiles, charts, tables, CSV); within the user's data scope (`GET /reports/summary`)
- [x] CSV of the whole report (customer.export); print or save as PDF
- [ ] Mail figures (sent, received, reply time), once the mail API exists

## Edit forms
- [x] One dialog for every record (`components/form-dialog.tsx`): customer, product, contact, list value, user, role. Title and buttons stay in view; unsaved changes survive Escape and a click outside

## Task 14: Final polish
- [x] Accessibility pass (keyboard, focus, labels, contrast): added skip-to-content link in `AppLayout`, visible focus ring on `AuditRow`, verified icon-only button `aria-label`s, `alt` attributes, semantic table headers, and `>=4.5:1` theme contrast. Live pass in Chrome on a production build with sample data (about 80 screens, dialogs and menus, desktop and phone width): axe-core scan plus a real keyboard walk. Fixed focus not returning after a dialog closes (`ReturnFocus`), focus rings on tab panels and charts, names for popovers, charts, the owner picker and the user menu, a navigation landmark, one `h1` per page, read-only role scrolling, and red button contrast. Still flagged, accepted: the select-all checkbox is drawn at 16px but has a larger click area. Not tried with a real screen reader (NVDA/VoiceOver)
- [x] Bundle splitting and performance check: Vite 8 Rolldown `codeSplitting.groups` splits `react-vendor`, `charts`, `radix`, `forms`, `i18n`, `tanstack`, `icons`, and `vendor`; `index` dropped from 710 kB to 112.5 kB (37.2 kB gzip) with zero chunk warnings
- [x] Translation review: every screen in 中文: reviewed full `en.json` and `zh.json`, added `common.skipToContent`, refined `reports.share`, `reports.teamTitle`, `audit.fields.is_active`, `audit.meta.by`, `mail.sentTitle`, and `mail.imagesBlocked`; `locales.test.ts` passes. Live check of the same screens in 中文 at both widths: translated Close, Loading, Notifications and the built-in role names; fixed the template list pushing its buttons out of the dialog, the login history squeezed on phones and menu items wrapping; no clipped or overlapping text left. The CSV file picker's own button follows the browser's language
