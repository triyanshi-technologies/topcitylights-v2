# TopCity CRM

A customer relationship manager for a sales team: customers and their contacts, follow-ups and products, with roles, an audit log and an English / Simplified Chinese interface.

| Folder | What it is |
|---|---|
| [`server/`](server) | REST API: NestJS, Prisma, PostgreSQL |
| [`client/`](client) | Web app: React, Vite, TypeScript, Tailwind, shadcn/ui |

## Features

- **Customers:** search, filters and sort kept in the URL; create and edit every field; contacts with one primary; a timeline of changes and follow-ups (notes, calls, meetings, visits); linked products; transfer to another owner; bulk transfer and delete; CSV import (checked before anything is saved) and export. Every customer has an owner, and deleting one is permanent.
- **Products:** catalog with an image per product, stored in the company Google Drive (or a Shared Drive).
- **Team:** invite users, give them a role, disable or enable them, see their devices and sign-ins. Roles combine permissions with a data scope: their own customers, or everyone.
- **Settings:** company details, the dropdown lists used on customers (type, source, grade, business type, country), the customer code format, and the Google Drive connection.
- **Audit log:** every data change and sign-in, written by the database itself and kept for 12 months, shown as plain sentences.
- **Account:** profile, password, two-factor authentication with recovery codes, devices, login history.

## Requirements

- Node.js 22 or later
- PostgreSQL 16 or later (Supabase works), plus a second, empty database for the e2e tests
- Optional: a Google OAuth client (Google sign-in and Drive) and a Resend API key (invitation and password emails)

## Run it locally

```bash
# API, on http://localhost:3000
cd server
cp .env.example .env          # fill in DATABASE_URL, APP_URL, WEB_ORIGIN, ENCRYPTION_KEY, MAIL_FROM
npm install
npm run db:migrate            # applies every migration
SEED_ADMIN_EMAIL=you@company.com npm run seed   # built-in roles, dropdown lists, and an invited first admin
npm run seed:demo             # optional: a sales team, the product catalog and customers with a history
npm run start:dev

# Web app, on http://localhost:5173
cd client
npm install
npm run dev
```

The web app calls the API through `/api`, which Vite proxies to `http://localhost:3000` (set `VITE_API_PROXY` to change it). In production, serve the API on the same origin under `/api`, or set `VITE_API_URL` to its address.

`npm run seed` is safe to run again: it re-syncs the built-in roles from code (`server/src/rbac/permissions.ts`) and only fills empty dropdown lists. It creates the admin in `SEED_ADMIN_EMAIL` if no user has that email yet, and prints a link to set its password. Without `RESEND_API_KEY`, emails are written to the API log instead of being sent.

`npm run seed:demo` is for development. It fills a CRM that has no customers and no products yet, and does nothing otherwise. The products are the real catalog of topcitylights.com; the customers are fictional (`server/src/seed-demo-data.ts`). Set `SEED_DEMO_PASSWORD` to sign in as the sales team, for example `li.wei@topcitylights.com`; without it they have no password. The audit log keeps the rows it writes, even if the customers are deleted later.

## Deploy to Vercel

Two Vercel projects from this one repository. Leave the framework, build and output settings alone: [`server/vercel.json`](server/vercel.json) and [`client/vercel.json`](client/vercel.json) set them.

| Project | Root Directory | Environment variables |
|---|---|---|
| API | `server` | `DATABASE_URL` (Supabase pooler, port 6543), `APP_URL`, `WEB_ORIGIN`, `ENCRYPTION_KEY`, `RESEND_API_KEY`, `MAIL_FROM`, and `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` if used |
| Web app | `client` | None. The API's address is in `client/vercel.json`; change it there if the API moves |

The browser only talks to the web app, which proxies `/api` to the API, so sign-in cookies stay on one domain. For a web app at `https://my-crm.vercel.app`:

- `WEB_ORIGIN=https://my-crm.vercel.app`, without a slash at the end
- `APP_URL=https://my-crm.vercel.app/api`: the web app's address, not the API's. Register the two Google redirect URIs with it.
- Don't set `VITE_API_URL`.

Migrations are not part of the build: run `npm run db:migrate` against the production database before deploying a version that has new ones.

Vercel Functions accept requests up to 4.5 MB, so larger product images and CSV imports fail there, although the app allows 20 MB and 10 MB.

## Tests and checks

| | Server (`server/`) | Client (`client/`) |
|---|---|---|
| Types | `npx tsc --noEmit` | `npx tsc -b` |
| Lint | `npm run lint` | `npm run lint` |
| Unit tests | `npm test` | `npm test` |
| End-to-end | `npm run test:e2e` | |
| Build | `npm run build` | `npm run build` |

The e2e suites run the API against the database in `TEST_DATABASE_URL`, which they **wipe and rebuild** on every run. They refuse to start if it is the same database as `DATABASE_URL`.

The client's locale test also enforces two text rules: headings and subheadings (keys ending in `title` or `description`) never end with a full stop, and neither does any other text of one sentence. English text uses straight quotes. Every English key must exist in Chinese.

## Roles and permissions

Permissions are defined in one place, `server/src/rbac/permissions.ts`; there is no permissions table. Each role has a set of permissions and a data scope: **Own customers** or **Everyone**. A customer outside a user's scope answers 404, so ids never reveal what exists.

| Built-in role | Sees | Can |
|---|---|---|
| Admin | Everyone | Everything |
| Manager | Everyone | All customer actions, mail |
| Salesperson | Own customers | View, create, edit and transfer customers, send mail |
| Viewer | Own customers | View customers |

Built-in roles can't be edited; clone one to make an editable copy.

## Google sign-in and Drive

With `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` set, users can sign in with Google (invited users only) and an admin can connect Drive in **Settings › Google Drive**. In the Google Cloud project of that OAuth client:

1. Enable the **Google Drive API**.
2. Add both authorised redirect URIs: `{APP_URL}/auth/oidc/google/callback` and `{APP_URL}/settings/drive/callback`.

The app asks only for the `drive.file` scope, so it can reach the files it creates and nothing else in the account. If connecting fails, the Drive settings page says why.

## Project notes

- Progress is tracked in [`client/docs/TASKS.md`](client/docs/TASKS.md) and [`server/docs/TASKS.md`](server/docs/TASKS.md).
- The colours are those of the earlier TopCity CRM (the vercel app): a slate top bar and side menu, `#3C83F6` as the brand colour. They are defined once, in [`client/src/index.css`](client/src/index.css).
- API responses use one envelope (`success`, `data`, `meta.nextCursor` for lists; `errorCode`, `message`, `details` for errors). Lists page with cursors, never offsets. OpenAPI docs are served at `/docs` when the API runs.
