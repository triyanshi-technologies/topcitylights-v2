# Phase 4: Products: design

Date: 2026-12-21. Builds on Phases 1–3 (envelope, RBAC, audit triggers, customers).

## Scope

1. **Product catalog** (`product.manage` to write, any signed-in user to read).
2. **Customer ↔ products**: many-to-many, with an optional note per link.
3. **One image per product, stored in Google Drive.** The company connects **one** Google
   account once (Settings → Google Drive); every image goes into a `TopCity CRM Products`
   folder in that account's Drive. Images stay when staff leave.

Out of scope: price, unit, category, stock (the field set is deliberately minimal), several
images per product, "customers who have product X" as a list filter, Phase 6's general file storage.

## Data

| table | columns | notes |
|---|---|---|
| `products` | id, name, sku, description?, is_active, image_file_id?, image_mime?, created_by? | `lower(sku)` unique. Audited. |
| `customer_products` | customer_id, product_id, note?, created_by? | PK (customer, product). Customer delete cascades; product delete is restricted. Audited. |
| `drive_connection` | id = 1, email, secret, folder_id, connected_by? | Single row. `secret` = the refresh token, AES-256-GCM with a key derived from `ENCRYPTION_KEY`. `audit_row()` already redacts a column named `secret`. Audited. |

## Google Drive

- Uses the sign-in OAuth client (`GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`). Without it every Drive route answers 404.
  Add `{APP_URL}/settings/drive/callback` to the client's authorised redirect URIs.
- Scopes: `openid email https://www.googleapis.com/auth/drive.file`. `drive.file` reaches only files this app created, nothing else in the account.
- `GET /settings/drive/connect` (`settings.manage`) returns `{ url }`; the web app navigates there.
  `state` = HMAC-SHA256 over (user id, expiry 10 min), keyed from `ENCRYPTION_KEY`; the callback
  checks it against the signed-in user, so a forged or replayed callback can't attach a foreign Drive.
- The callback exchanges the code (`access_type=offline`, `prompt=consent`, so a refresh token is
  always returned), creates the folder, stores the row and redirects to `{WEB_ORIGIN}/settings/drive?connected=1`
  (or `?error=drive`).
- Access tokens are cached in memory until a minute before expiry. A revoked grant (`invalid_grant`) → 409 `DRIVE_NOT_CONNECTED`.
- `DELETE /settings/drive` revokes the token (best effort) and removes the row. Files stay in Drive;
  reconnecting the same account makes them reachable again.

## Images

- `PUT /products/:id/image`: multipart `file`, ≤ 5 MB, JPEG/PNG/WebP **by magic bytes** (the
  client's MIME type is not trusted). Upload to Drive first, then save the file id; on a DB failure
  the new file is deleted. The previous file is deleted after the commit (best effort, logged).
- `DELETE /products/:id/image` clears it the same way.
- `GET /products/:id/image` streams the file from Drive through the API (Drive files are private).
  The stored MIME type is sent with `nosniff`. Responses carry `imageUrl = /products/:id/image?v=<fileId>`,
  so the browser may cache for a day (`private`).

## API

| route | permission |
|---|---|
| `GET /products?q&active&cursor&limit` | signed in. `q` = name/SKU contains (ILIKE); keyset on (name, id). |
| `GET /products/:id` | signed in |
| `POST /products`, `PATCH /products/:id` | `product.manage`. Duplicate SKU → 409 `ALREADY_EXISTS`. |
| `DELETE /products/:id` | `product.manage`. Linked to a customer → 409 `PRODUCT_IN_USE` (deactivate it instead). Deletes the image. |
| `PUT/DELETE /products/:id/image`, `GET …/image` | `product.manage` / signed in |
| `GET /customers/:id/products` | `customer.read` + customer visible |
| `PUT /customers/:id/products/:productId` `{ note? }` | `customer.update` + customer editable. Adds or updates the note. Adding an inactive product → 400 `INVALID_REFERENCE`. |
| `DELETE /customers/:id/products/:productId` | `customer.update` + customer editable. 404 `PRODUCT_NOT_FOUND` if not linked. |
| `GET/DELETE /settings/drive`, `GET /settings/drive/connect`, `GET /settings/drive/callback` | `settings.manage` |

Link changes go on the customer timeline as `UPDATED` with `meta.product = { action, name }`, like contacts.

New error codes: `PRODUCT_NOT_FOUND`, `PRODUCT_IN_USE`, `DRIVE_NOT_CONNECTED`, `DRIVE_ERROR` (502), `UNSUPPORTED_MEDIA_TYPE` (415).

## Tests

Unit: the cipher and state (round trip, tamper, expiry, wrong user), image sniffing. e2e (`test/phase4.e2e-spec.ts`):
catalog CRUD and permissions, SKU conflict, links and timeline, delete-in-use, and the image flow
with `DriveClient` stubbed on its prototype (as GeoIP is), so tests never call Google.
