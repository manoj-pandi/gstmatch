# GSTMatch API plan

The roadmap for Modules 1–7. Module 0 (setup) is done. Each module ships its backend API,
its frontend pages (matching the design), the wiring between them, and tests.

## Conventions (all modules)

- Every path starts with `/api`. The browser calls the Vercel domain; Next.js forwards to Render.
- JSON in and out. Errors are always `{ "error": "message for the user" }` (read by `frontend/src/lib/api.ts`).
- Logged-in user: a signed JWT in an httpOnly, `SameSite=Lax`, `Secure` cookie named `session`.
  First-party thanks to the rewrite, so no CORS.
- Every query is scoped to the logged-in user. Someone else's id gives `404`, not `403`.
- IDs: UUIDs. Money: `Decimal(14,2)` in rupees. Month: `period` as `"2026-11"`.
- Uploaded files are read in memory, parsed, and dropped. Only the extracted rows are stored.
- Table names below are Prisma models; each module adds its own in a migration.

---

## Module 1: Auth ✅

| Method | Path | Request | Response |
|---|---|---|---|
| POST | `/api/auth/signup` | `{ role: "accountant" \| "owner", email, password }` | `201 { user }` + cookie |
| POST | `/api/auth/login` | `{ email, password }` | `200 { user }` + cookie |
| POST | `/api/auth/logout` | none | `204`, cookie cleared |
| GET | `/api/auth/me` | none | `200 { user }` or `401` |
| POST | `/api/auth/forgot-password` | `{ email }` | `202` always (never reveals whether the email exists) |
| POST | `/api/auth/reset-password` | `{ token, password }` | `204` |
| GET | `/api/auth/google` | query `role` (sign-up page only) | redirect to Google, sets a 10-minute `google_login` cookie (state + PKCE) |
| GET | `/api/auth/google/callback` | query `code`, `state` from Google | redirect to `/dashboard` + cookie, or `/login?error=google…` |

`user = { id, email, role, name }`. Strict rate limits on login, signup and forgot-password.

**Tables**
- `User` (`users`): `id` PK, `email` unique (stored lowercase), `passwordHash` (null for Google-only), `role` enum(accountant, owner), `name`, `googleId` unique nullable, `emailVerifiedAt`, `sessionVersion` (bumped to log out everywhere), `createdAt`, `updatedAt`
- `PasswordResetToken` (`password_reset_tokens`): `id` PK, `userId` FK → User (cascade), `tokenHash` unique, `expiresAt` (1 hour), `usedAt`

**Frontend:** wire `/login` and `/signup` (they already call these endpoints). Build `/forgot-password` and `/reset-password`.
Sidebar user comes from `/api/auth/me`. App pages redirect to `/login` when logged out (`src/proxy.ts`), except sample mode (`?sample=1`).
The role decides the wording (replaces `?as=owner` for logged-in users).

**Email:** Render's free plan blocks SMTP ports, so reset emails use Resend's HTTP API (free tier).
Without a key, the reset link is printed to the server log in development.

## Module 2: Clients

| Method | Path | Request | Response |
|---|---|---|---|
| GET | `/api/clients` | none | `{ clients: [{ id, name, gstin, stateName, lastPeriod }] }` |
| POST | `/api/clients` | `{ name, gstin }` | `201 { client }`; `409` if this user already has that GSTIN |
| GET | `/api/clients/:id` | none | `{ client }` |
| PATCH | `/api/clients/:id` | `{ name }` | `{ client }` |
| POST | `/api/clients/:id/switch` | none | `204` (sets `User.currentClientId`) |
| GET | `/api/gstin/:gstin/check` | none | `{ valid, stateCode, stateName, pan, error? }`: format + checksum, offline, free |

An owner account gets one client (their own business), created on first visit.

Adds `User.currentClientId` (FK → Client, nullable) for the client switcher.

**Tables**
- `Client`: `id` PK, `userId` FK → User, `name`, `gstin`, `stateCode`, `createdAt`, `archivedAt`; unique (`userId`, `gstin`)

**Frontend:** build `/clients/new` (Add client, live GSTIN check) and the client switcher in the sidebar.

## Module 3: Uploads & parsing

| Method | Path | Request | Response |
|---|---|---|---|
| POST | `/api/reconciliations` | `{ clientId, period }` | `201 { reconciliation }`, or the existing one for that month |
| POST | `/api/reconciliations/:id/gstr2b` | multipart `file` (.json or .xlsx) | `{ rows, warnings[] }` |
| POST | `/api/reconciliations/:id/purchases` | multipart `file` (.xlsx or .csv) | `{ rows, warnings[] }` |
| DELETE | `/api/reconciliations/:id/:kind` | `kind` = gstr2b \| purchases | `204` (removes those rows) |
| GET | `/api/reconciliations/:id` | none | `{ reconciliation, counts }` |

Files are checked by content (`file-type`), size-limited, and parsed in memory with `exceljs` or `papaparse`.
Invoice numbers are also stored normalised (uppercase, no spaces or punctuation) for matching.

**Tables**
- `Reconciliation`: `id` PK, `clientId` FK → Client, `period`, `status` enum(draft, processing, needs_review, done, failed), `error`, `createdAt`, `finishedAt`; unique (`clientId`, `period`)
- `Gstr2bRow`: `id` PK, `reconciliationId` FK (cascade delete), `supplierGstin`, `supplierName`, `invoiceNo`, `invoiceNoKey`, `invoiceDate`, `taxableValue`, `igst`, `cgst`, `sgst`, `cess`, `itcAvailable`, `sourceRow`; index (`reconciliationId`, `supplierGstin`)
- `PurchaseRow`: same value columns, plus `source` enum(register, ai_bill), `fieldConfidence` jsonb, `needsReview`, `reviewedAt`

**Frontend:** build `/reconciliations/new` (Upload).

## Module 4: Matching engine

| Method | Path | Request | Response |
|---|---|---|---|
| POST | `/api/reconciliations/:id/run` | none | `202 { status: "processing" }` (queues a pg-boss job) |
| GET | `/api/reconciliations/:id/status` | none | `{ status, progress, error? }`; the Processing page polls it |
| POST | `/api/reconciliations/:id/retry` | none | `202` |

Matching: same supplier GSTIN + normalised invoice number. Then fuzzy invoice number
(`fastest-levenshtein`) and amount/date tolerances, with a reason for every mismatch.
pg-boss runs inside the web process, because Render's free plan has no background workers.
It uses `DIRECT_URL` (session pooler) and keeps its own tables in the `pgboss` schema.

**Tables**
- `MatchResult`: `id` PK, `reconciliationId` FK (cascade), `purchaseRowId` FK unique nullable, `gstr2bRowId` FK unique nullable, `status` enum(matched, mismatch, missing_in_2b, only_in_2b), `reasons` jsonb `[{ field, ours, theirs }]`, `amountAtRisk`

**Frontend:** build `/reconciliations/[id]` (Processing) with its Process failed state.

## Module 5: Reports

| Method | Path | Request | Response |
|---|---|---|---|
| GET | `/api/reconciliations/:id/report` | query `status`, `supplier`, `q` | `{ summary, rows, suppliers }` |
| GET | `/api/reports` | query `clientId` | `{ reports: [{ id, clientName, period, counts, safeToClaim, atRisk }] }` |
| GET | `/api/reconciliations/:id/export.xlsx` | none | Excel file (`exceljs`) |
| GET | `/api/reconciliations/:id/suppliers/:gstin/message` | none | `{ text }`, ready to paste into WhatsApp or email |
| POST | `/api/reconciliations/:id/share` | none | `201 { url, expiresAt }` (30 days) |
| DELETE | `/api/share-links/:id` | none | `204` (revoke) |
| GET | `/api/share/:token` | none, public | read-only report; `404` when expired or revoked |

PDF download = the report page's print stylesheet (browser "Save as PDF"). Free, no server library.

**Tables**
- `ShareLink`: `id` PK, `reconciliationId` FK (cascade), `tokenHash` unique, `expiresAt`, `revokedAt`, `createdAt`

**Frontend:** build `/reconciliations/[id]/report` (Report), `/reports` (Reports), `/share/[token]` (Client view).

## Module 6: AI bill reading (demo) + Review

| Method | Path | Request | Response |
|---|---|---|---|
| POST | `/api/reconciliations/:id/sample-bills` | none | `202`: Gemini reads the built-in sample bills |
| GET | `/api/reconciliations/:id/review` | none | `{ items: [{ rowId, field, value, confidence }] }` |
| PATCH | `/api/purchase-rows/:id` | `{ invoiceNo?, invoiceDate?, taxableValue?, ... }` | `{ row }` |
| POST | `/api/reconciliations/:id/review/done` | none | `202` (re-runs matching) |

Demo only: Gemini (free tier) reads the sample bill images shipped with the app. Users' files are never sent to it.
Low-confidence fields are flagged for review.

**Tables:** no new tables. Uses `PurchaseRow.source = ai_bill`, `fieldConfidence`, `needsReview`, `reviewedAt`.

**Frontend:** build `/reconciliations/[id]/review` (Review). `/review` lists what needs review.

## Module 7: Dashboard

| Method | Path | Request | Response |
|---|---|---|---|
| GET | `/api/dashboard` | query `clientId` | `{ client, period, billsChecked, matched, billsToReview, suppliersToContact, safeToClaim, atRisk, recent[] }` (same shape as `SAMPLE` in `frontend/src/lib/sample-data.ts`) |

**Tables:** none. The numbers are computed from Module 3–5 data.

**Frontend:** `/dashboard` shows real numbers. Sample mode (`?sample=1`) stays for visitors.
