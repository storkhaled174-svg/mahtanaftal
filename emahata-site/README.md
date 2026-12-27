# E-MAHATA: isolated production-source recovery + signed order cards

This directory restores the static HTML/JavaScript + Vercel Node API version of the site. The repository-root Next.js/Prisma application is different and remains unchanged. **No database contents are copied into Git.** This change is a review branch, not a production release. Do not change the project's root directory or merge/promote as part of review.

## Local checks

```sh
cd emahata-site
npm ci
npm test
for f in tests/*.cjs; do node "$f" || exit; done
node scripts/build.mjs
```

The build copies only allowlisted static assets into `public/`. Server code and tests are not served as static files. The dedicated card uses bundled Cairo Arabic/Latin fonts (OFL-1.1), without external font requests. QR generation runs locally using bundled `qrcode` (MIT), not a third-party QR service.

## Runtime configuration (operator action before release)

Keep existing server-only `DATABASE_URL` and `ADMIN_PASSWORD`. No new database or connection is needed. Independently generate a cryptographically random secret with at least 32 bytes, and set it yourself as server-only `ORDER_SHARE_SECRET` in the intended Vercel environment using `vercel env add ORDER_SHARE_SECRET`. Never paste secrets into chat or Git. Redeploy only the intended preview when testing; production release requires separate approval.

No environment values were read or changed for this branch. If signing is not configured, registration still succeeds, but the receipt explicitly says its link is unavailable. Admin issuance returns 503 until configured. The preview environment is not connected to production storage by this change.

## Access model

- New successful registration returns a relative signed `/order#...` path. The confirmation card displays its QR, direct link, QR PNG download, and print/save-as-PDF (browser print dialog).
- Existing orders: authenticated admin opens details or the QR/card button, then generates a fresh signed link. No row changes are necessary. Admin print opens the dedicated card; print there.
- Links expire after 90 days. Rotating `ORDER_SHARE_SECRET` invalidates all existing links, including printed QRs. Generate new links in admin after rotation/expiry. There is no per-order revocation without a future persistence change.
- A link is a **bearer capability**: anyone with it can read that order's permitted customer fields, including identity/address. A signature prevents forging, not forwarding. Do not share links or screenshots publicly. More restrictive distributor access would require authentication beyond this feature.
- Fragment keeps the token out of HTTP URLs/referrers; the browser sends it only to `/api/order` as Authorization. No token storage in localStorage; private/no-store responses, no external resources on the order page, robots excluded, deny framing.
- Read API verifies before accessing storage, scopes a parameterized SELECT to one order, and explicitly returns customer/identity/vehicle/size/quantity/address/date/current status. No payment-card values/expiry, internal notes, or arbitrary JSON fields. Data uses `textContent`, not HTML interpolation.
- State is read from Neon at page load/refresh. An initially new order displays “قيد الانتظار”; other statuses follow existing effective-status semantics. Missing historical fields display “غير مسجل”, never invented values.

## Database safety

Uses existing `mhatati_orders` columns (`id`, `data`, `order_sequence`, `created_at`). Removed recovered request-time CREATE/ALTER from orders and CREATE from visitors; no migration, DDL, backfill, reset, or data deletion is introduced. Existing authenticated order editing/deletion and registration behavior are preserved, not exercised against production during review. New share endpoints execute SELECT only.

## Verification limits

Automated checks use synthetic records and mocked SQL only: signatures, expiry/tamper/rotation, auth, scoped queries, allowlist, live status changes, absent records, QR encode/decode, existing regressions. Real Neon readback, real admin login, customer submission, physical QR scan and printer/PDF output require a configured non-production environment and operator review. Do not seed or submit synthetic customer records to production. No production URLs/domains or settings are changed by this branch.

## Maintenance mode

Set server-side `MAINTENANCE_MODE=true` in Vercel and redeploy to close every
page and API route (HTTP 503); assets are blocked except the two Arabic font files used by the maintenance screen; no storage or order configuration changes.
Set it to `false` and redeploy to reopen the existing site.

Set server-only sensitive `MAINTENANCE_UNLOCK_SECRET` yourself in Production and
Preview. Never put its value in Git, client JavaScript, screenshots or PR text.
Visit `/?unlock=<your-secret>` to receive a Secure, HttpOnly, SameSite=Strict
browser-session cookie (signed, maximum 12 hours). The redirect removes the
parameter from the address bar; treat the initial URL as a password, as browser
history/infrastructure may still record it. Anyone holding it can bypass the
maintenance gate; existing admin password authentication is still required.
A missing secret leaves the public gate closed with no bypass. Rotating it
revokes sessions. The maintenance page contains no navigation or unlock option.

The submission script checks availability before either order destination.
This does not disable Formcarry itself: direct requests to its public external
endpoint, old cached code, other historic deployments and requests already in
flight cannot be revoked by this deployment. Disabling Formcarry itself would
require a separate operator action; its settings are intentionally untouched.

## Clean launch and explicit history cleanup

`STATS_RESET_AT` is the server-only UTC ISO launch boundary. Set it **once** in
Production and redeploy this version. Do not advance it on routine releases.
The active list, search, pagination, CSV and order/customer/status counters all
use database `created_at >= STATS_RESET_AT`. Historical rows are excluded in
SQL, not downloaded and hidden by the browser. Missing configuration retains
all-time records; invalid configuration reports an error, never fabricated zeros.
Today's registrations use Africa/Algiers. Visitor totals use `last_seen` since
the same boundary; a returning browser counts when it visits again. Real new
traffic may legitimately make counters nonzero immediately after launch.

This rollout **does not delete historical data automatically**. To permanently
remove it, sign into the existing admin dashboard and use
**حذف السجل السابق لنقطة البداية نهائياً**. Read the warning, accept it, then type
**حذف السجل القديم**. The POST `/api/clear-history` requires the existing admin
password, exact same origin, JSON, an explicit confirmation and the server's
current boundary. There is no unauthenticated reset URL, new secret, build hook,
or deletion on GET/poll/page load. Both tables are cleaned atomically with scoped
DELETE queries; orders received since launch and recently active visitor hashes
survive even if cleanup is retried. The response verifies remaining old rows.
If the database fails, the UI reports failure, not success. Use only the current
production deployment for cleanup. Older deployments may still expose history
until cleanup; existing old signed order links stop working after row deletion.

The alternative operator SQL is `scripts/clear-order-history.sql`. Its timestamp
is fixed for this release: verify it against Production STATS_RESET_AT before
execution. It is never run by the build. No tables, integration, sequences,
configuration or Formcarry forms are removed. External Formcarry copies,
exports, mail and provider backups are outside this operation.

The six independent statuses, notes, copy/call/edit/delete, compact details,
search and 10/20/all pagination remain. Legacy combined numbered statuses are
normalized on read, never offered in the selector; combined old note labels
cannot create duplicate KPI cards. Display numbers derive from the active list;
technical record identifiers/sequences remain stable to avoid collisions.

Automated tests use synthetic records and mocked SQL only. They verify the empty
launch list/counters, all statuses and new arrivals, pagination, auth/origin and
confirmation rejection, scoped atomic cleanup and safe error reporting. Real
production counts, admin login and deletion readback require application access;
no fake customer/visitor records are created by testing.


## Compact cards and registration confirmation

Order cards start collapsed, including after selecting a KPI/filter. Their short
header retains the list serial number, customer name, independent status select,
and one row of phone-copy/call/delete/expand controls. Every existing detail,
note editor, quick note and QR/card action remains in the expanded panel.

The existing idempotent `/api/orders` write is authoritative for registration.
Only a confirmed database response opens the receipt and resets the form. A
failed response retains the form and reference for retry. The existing Formcarry
endpoint receives a **best-effort secondary copy**, after database confirmation;
its failure/quota/CORS cannot turn a saved order into a customer-facing error.
There is no durable delivery queue or guaranteed Formcarry retry in this change.
Do not rely on Formcarry as the sole order ledger; the admin database remains
canonical. No integration settings, database schema, launch boundary, statuses,
navigation or registration options change. QR/admin refresh failures likewise do
not invalidate an already saved order. Tests use synthetic records only.

## Registration bot protection (configure before releasing this branch)

This review branch builds on `feat/admin-detail-delete`, the deployed source,
not the older `main` application. It does not pause the site or change live settings.

Create a Cloudflare Turnstile **Managed** widget for the actual public domain
hostnames. Configure its hostname restrictions there. Set these variables yourself
in the intended Vercel environment with `vercel env add <NAME>`:

- `TURNSTILE_SITE_KEY`: the public widget site key.
- `TURNSTILE_SECRET_KEY`: the server-only secret key. Never paste it into chat/Git.
- `TURNSTILE_HOSTNAMES`: comma-separated exact allowed hostnames (no scheme/path),
  matching the widget and domains that actually accept registrations. Add a specific
  preview hostname when testing previews; do not permit every `vercel.app` hostname.

Redeploy after configuration. Missing configuration, unavailable Cloudflare,
missing client script, wrong hostname/action or failed challenge **rejects new
registrations**; existing pages and admin authentication remain available. Do not
release before preview verification with the configured widget. No production
configuration or release is performed by creating this PR.

Every valid POST must pass server-side Siteverify before database access. Tokens
are never saved in orders or forwarded to Formcarry. Every retry obtains a fresh
challenge token while retaining the order reference/date; a saved identical retry
returns its receipt without another row, including at the rate limit.

After verification, one existing-table transaction serializes check/insert across
instances: at most **5 accepted new registrations per Vercel client IP in 15
minutes**. This limits successful registrations, not all HTTP attempts; it is not
a WAF/DDoS limiter. IPs are HMAC-pseudonymized with the Turnstile secret, never
stored raw; rotating it resets that IP window. Vercel must supply
`x-vercel-forwarded-for`; local runs need a test harness. An upstream proxy may
share one IP among visitors and trigger false positives; review the limit before
launch. Old/unprotected deployments must not retain a public write path to the
same database if this is to protect every entry point.

Within 24 hours, reject a new reference with the same national identity, or the
same primary phone + tire brand + size. These rules can reject legitimate repeat
orders; they do not verify identity or phone ownership. The server uses database
`created_at`, never the customer date. No tables/migrations/deletions are added.
The short advisory lock and recent-row JSON predicates should be monitored at
high volume; a dedicated indexed limiter is a future scaling option.

The database is canonical. The historical Formcarry endpoint still exists and
can receive direct spam independently; this change cannot secure that external
endpoint or revoke old cached forms. The current form's native action no longer
posts there, and its best-effort copy is sent only after a protected database save.
SMS ownership verification is not included. No solution guarantees that all
submitted details are genuine.
