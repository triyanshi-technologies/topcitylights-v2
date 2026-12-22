# TopCity CRM Frontend: Task Tracker

A task is ticked `[x]` only after it is built **and** checked: typecheck, lint, tests, build, and a look in the browser (desktop + mobile, English + 中文).
`[~]` = built and passing typecheck/lint/tests/build, browser check still to do.

Design: [mail-customer-menu-design.md](../mail-customer-menu-design.md) (colors, 45px navy top bar, light side menu, 4px radius, 32px controls). Light theme only.

Stack: React 19, Vite 8, TypeScript 6, Tailwind 4, shadcn/ui (Radix, Nova), React Router 8, TanStack Query 5, TanStack Table, React Hook Form + Zod, i18next (English / 简体中文), sonner, Vitest.
API: the NestJS server in `../server` (proxied at `/api` in dev). Old app for reference: `D:\Vraj\TopCity Light(vercel)`.

**State:** server data lives in TanStack Query; language in i18next; filters and paging in the URL. No Zustand/Redux unless a real shared client state appears.

---

## Task 1: Foundation
- [x] Path alias `@/`, Vite `/api` proxy to the server
- [x] shadcn/ui init (Radix, Nova, lucide), base components added
- [x] Theme from the design spec: `#1366FF` brand, navy top bar, filled grey inputs, 4px radius, Chinese font stack; dark mode removed
- [x] i18n: English + Simplified Chinese, type-safe keys, saved choice, `<html lang>` updates
- [x] API client: response envelope, `ApiError`, translated message for every server `errorCode`
- [x] Global error handling: toast on failed mutations / background refetches, no retry on 4xx, route error boundaries (full page + inside the shell, request ID shown)
- [x] 404 page
- [x] Responsive app shell: 45px navy top bar (brand, language, user menu), side menu below it (icon-collapsible with a bottom collapse bar on desktop, sheet on mobile)
- [x] Typecheck, lint, production build pass
- [ ] Browser check (desktop + mobile, both languages)

## Task 2: Authentication
- [~] Sign-in page: email/password, Google (`?error=google` handled), split layout with brand panel, language switch
- [~] Two-factor step `/login/verify`: 6-digit code (auto-submits), recovery code fallback; works after Google sign-in too
- [~] Forgot password (same answer for unknown emails), reset password `/reset-password?token=`, accept invite `/accept-invite?token=` (signs in)
- [~] Current user from `/me`; `RequireAuth` guard; any 401 from any request sends to sign-in and back to the same page (safe redirects only)
- [~] Permission helper `useCan()`; nav items take an optional `permission`
- [~] User menu in the top bar: name, email, role, department, sign out (clears all cached data)
- [x] API checked through the dev proxy: error codes, CSRF origin check, Google redirect, deep links
- [x] Unit test: redirect safety and avatar initials (`npm test`)
- [ ] Browser check, incl. a real sign-in (needs a test account)
- [ ] Profile link in the user menu (with Task 3)

## Task 3: Profile and security
- [ ] Profile: name, phone, avatar
- [ ] Change password
- [ ] Two-factor: enroll (QR), confirm, recovery codes, disable
- [ ] Devices (sessions): list, sign out one / all others
- [ ] Login history

## Task 4: Customers list
- [ ] Table with search, filters, sort, cursor paging, total count (state in URL)
- [ ] Mobile card layout
- [ ] Star / unstar
- [ ] Status tabs: Active, Public Pool, Recycle Box
- [ ] Bulk actions: transfer, release, delete, restore

## Task 5: Customer detail
- [ ] Create / edit customer form (all fields, dropdown lists)
- [ ] Overview, contacts (one primary)
- [ ] Timeline: system events and notes (note, call, meeting, visit)
- [ ] Products linked to the customer
- [ ] Actions: transfer, release, claim, delete, restore, delete permanently

## Task 6: Customer import / export
- [ ] CSV import with dry run and row errors
- [ ] CSV export of the current filters

## Task 7: Products
- [ ] Catalog: search, paging, create / edit / delete
- [ ] Product image upload (Google Drive)
- [ ] Customers of a product

## Task 8: Settings
- [ ] Company settings (name, logo, details, timezone)
- [ ] Dropdown lists: Type, Source, Grade, Business type, Country
- [ ] Customer code format
- [ ] Google Drive connection and Shared Drive storage

## Task 9: Users, roles, departments
- [ ] Users: invite, edit, disable / enable, resend invite, their devices and logins
- [ ] Roles: list, create, edit permissions and data scope, clone, delete
- [ ] Departments: tree, create, edit, move, delete

## Task 10: Audit log
- [ ] Filterable, paged audit log

## Task 11: Dashboard
- [ ] Summary cards and recent activity from the existing endpoints

## Task 12: Final polish
- [ ] Accessibility pass (keyboard, focus, labels, contrast)
- [ ] Bundle splitting and performance check
- [ ] Translation review: every screen in 中文
