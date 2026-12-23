# GSTMatch API plan

The roadmap for Modules 1–7. Module 0 (setup) is done. Each module ships its backend API,
its frontend pages (matching the design), the wiring between them, and tests.

## Conventions (all modules)

- Every path starts with `/api`. The browser calls the Vercel domain; Next.js forwards to Render.
- JSON in and out. Errors are always `{ "error": "message for the user" }` (read by `frontend/src/lib/api.ts`).
  Some errors add `details` the page can act on, e.g. a GSTR-2B for the wrong GSTIN:
  `{ error, details: { code: "gstr2b_wrong_gstin", fileGstin, clientGstin, fileMonth, otherClient? } }`.
  `otherClient` is only ever one of the logged-in user's own clients.
- Logged-in user: a signed JWT in an httpOnly, `SameSite=Lax`, `Secure` cookie named `session`.
  First-party thanks to the rewrite, so no CORS.
- Every query is scoped to the logged-in user. Someone else's id gives `404`, not `403`.
- IDs: UUIDs. Money: `Decimal(14,2)` in rupees (parsers work in integer paise, so nothing passes through floats). Month: `period` as `"2026-11"`.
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

## Module 2: Clients ✅

All routes need a login and only ever see the logged-in user’s own clients. Another user’s client id (or a malformed id) answers `404 { error: "Client not found." }`, so ids can’t be probed.

| Method | Path | Request | Response |
|---|---|---|---|
| GET | `/api/clients?q=` | `q` matches part of the name (any case) or GSTIN | `{ clients: [Client] }`, newest first |
| POST | `/api/clients` | `{ name, gstin }` | `201 { client }`; `400` bad name/GSTIN; `409` “You’ve already added this GSTIN.”, “Your account already has a business.” (owner) or the 500-client limit |
| GET | `/api/clients/:id` | none | `{ client }` |
| PATCH | `/api/clients/:id` | `{ name?, gstin? }` | `{ client }`; `409` duplicate GSTIN |
| PUT | `/api/me/current-client` | `{ clientId }` | `{ client }`; sets `User.currentClientId` |
| GET | `/api/auth/me` | none | `{ user }` now includes `currentClientId` |

`Client` in replies: `{ id, name, gstin, stateCode, stateName, pan, status, createdAt }`. `status` is always `"Not started"` until Module 3.

Rules: name 2–120 characters; GSTIN checked by `backend/src/lib/gstin.ts` (format, state code incl. 97/99, official check digit), stored uppercase; a business owner has exactly one client; an accountant at most 500; adding clients is rate-limited to 60 per 15 minutes per user. The first client added becomes the current one. No delete in this module.

**Tables** (migration `20261223000000_clients`)
- `clients`: `id` PK, `ownerId` FK → users (cascade), `name`, `gstin`, `stateCode`, `pan`, `createdAt`, `updatedAt`; unique (`ownerId`, `gstin`); index (`ownerId`, `createdAt` desc)
- `users.currentClientId` FK → clients (set null), only ever set to one of the user’s own clients

**Frontend:** `ClientsProvider` (list, picked client, one shared Add dialog; never fetches in sample mode), `AddClientDialog` (modal / phone bottom sheet, live GSTIN hint, State + PAN cards, shake, inline server errors, success view), `ClientSwitcher` in the sidebar (search by name or GSTIN, keyboard listbox; owners see their business instead), dashboard heading + empty-state wiring, `/clients/new` opens the same dialog. `frontend/src/lib/gstin.ts` is a copy of the GSTIN rules, kept equal by `backend/tests/gstinParity.test.ts`.

## Module 3: Uploads & parsing ✅

One **Period** per client and month holds that month's files and rows.

| Method | Path | Request | Response |
|---|---|---|---|
| POST | `/api/clients/:clientId/periods` | `{ month: "2026-11" }` | `201 { period }`, or `200 { period }` if that month already exists |
| GET | `/api/clients/:clientId/periods` | none | `{ periods: [{ id, month, status, … }] }`, newest month first |
| GET | `/api/periods/:id` | none | `{ period }`: the summary below |
| POST | `/api/periods/:id/gstr2b` | multipart `file` (.json or .xlsx) | `{ period }`; replaces any earlier 2B in one transaction |
| POST | `/api/periods/:id/purchase-files` | multipart `file` (.xlsx or .csv) | `201 { file, headers, mapping, mappingSource, preview (10 rows) }`; the rows wait in staging |
| GET | `/api/purchase-files/:id` | none | the same staging view, to reopen "Check columns" |
| POST | `/api/purchase-files/:id/mapping` | `{ mapping: { field: columnIndex } }` | `{ file, saved, skipped, rowsWithProblems, problems (first 50), period }` |
| DELETE | `/api/source-files/:id` | none | `{ period }`; the file's rows go with it |

**Period summary:** `{ id, month, status, client, gstr2b: { file, invoices, suppliers, totalItc, notUsed, skipped } | null, purchaseFiles[], purchaseRows, warningRows }`. Status is `ready` once it has a 2B and at least one saved purchase file, otherwise `draft`.

**Rules**
- Files are read in memory (multer memory storage) and dropped. Nothing is written to disk; only rows and small file info are kept.
- 10 MB per file, 10 purchase files per month, 20,000 rows per file, 60 uploads per 15 minutes per user.
- The type is checked from the content (`file-type`), not the name. PDF and photos answer `415` "Reading PDF and photo bills comes in a later update…". Old `.xls` is refused with a "save as .xlsx" hint.
- `.xlsx` files go through `zipGuard` before `exceljs`: at most 2,000 entries and 64 MB unpacked, each entry inflated with a size cap, and sheet rows counted before parsing (zip-bomb and huge-sheet guard).
- 2B checks: is it a GSTR-2B at all, is it for this client's GSTIN, and is it for this month. `b2b`, `b2ba` and `cdnr` are read; other sections are counted as "not used yet".
- Purchase register: header row found in the first 15 rows, columns suggested from common names (or last month's mapping for this client). Row problems are warnings, not failures. Staged rows expire after 24 hours (`410` after that).
- Money is parsed to integer paise and stored as `Decimal(14,2)`. Invoice numbers are stored exactly as written; Module 4 normalises them.

**Tables**
- `Period`: `id`, `clientId` FK (cascade), `month` char(7), `status` enum(draft, ready, matching, done, failed); unique (`clientId`, `month`)
- `SourceFile`: `id`, `periodId` FK (cascade), `kind` enum(gstr2b, purchase), `status` enum(staged, saved), `originalName`, `size`, `rowCount`, `warningCount`, `mapping` jsonb, `details` jsonb (2B summary), `uploadedAt`
- `Gstr2bInvoice`: `periodId`, `sourceFileId` (both cascade), `section` enum(b2b, b2ba, cdnr), `supplierGstin`, `supplierName`, `documentNo`, `documentDate`, `documentType`, `originalDocumentNo/Date` (b2ba), `placeOfSupply`, `reverseCharge`, `itcAvailable`, `itcReason`, `taxableValue`, `igst`, `cgst`, `sgst`, `cess`, `invoiceValue`, `supplierFiledOn`, `supplierPeriod`, `sourceRow`
- `PurchaseBill`: `periodId`, `sourceFileId` (both cascade), `sourceRow`, `supplierGstin`, `supplierName`, `invoiceNo`, `invoiceDate`, `taxableValue`, `igst`, `cgst`, `sgst`, `cess`, `total`, `problems` jsonb
- `PurchaseStaging`: `ownerId` FK → User (cascade), `sourceFileId` unique (cascade), `headerRow`, `headers` jsonb, `rows` jsonb, `expiresAt`
- `Client.purchaseMapping` jsonb: the last confirmed column mapping, suggested next month.

**Frontend:** `/reconciliations/new?client=<id>` (month picker, default last month, earlier months list) → `/reconciliations/<periodId>` (Upload page: GSTR-2B card, purchase drop zone with per-file progress, column mapping dialog, Ready to match card with "Start matching" disabled until Module 4, tip). Sample mode (`?sample=1` or `/reconciliations/sample`) plays the design's sample without calling the API. Test files: `samples/` (see its README).

## Module 4: Matching engine

| Method | Path | Request | Response |
|---|---|---|---|
| POST | `/api/periods/:id/run` | none | `202 { status: "processing" }` (queues a pg-boss job) |
| GET | `/api/periods/:id/status` | none | `{ status, progress, error? }`; the Processing page polls it |
| POST | `/api/periods/:id/retry` | none | `202` |

Matching: same supplier GSTIN + normalised invoice number. Then fuzzy invoice number
(`fastest-levenshtein`) and amount/date tolerances, with a reason for every mismatch.
pg-boss runs inside the web process, because Render's free plan has no background workers.
It uses `DIRECT_URL` (session pooler) and keeps its own tables in the `pgboss` schema.

**Tables**
- `MatchResult`: `id` PK, `periodId` FK (cascade), `purchaseBillId` FK unique nullable, `gstr2bInvoiceId` FK unique nullable, `status` enum(matched, mismatch, missing_in_2b, only_in_2b), `reasons` jsonb `[{ field, ours, theirs }]`, `amountAtRisk`

Matching sets `Period.status` to `matching`, then `done` or `failed`; the Upload page is locked while it runs.

**Frontend:** `/reconciliations/[id]` shows Processing (and its Process failed state) instead of the Upload page while the period is matching or failed.

## Module 5: Reports

| Method | Path | Request | Response |
|---|---|---|---|
| GET | `/api/periods/:id/report` | query `status`, `supplier`, `q` | `{ summary, rows, suppliers }` |
| GET | `/api/reports` | query `clientId` | `{ reports: [{ id, clientName, period, counts, safeToClaim, atRisk }] }` |
| GET | `/api/periods/:id/export.xlsx` | none | Excel file (`exceljs`) |
| GET | `/api/periods/:id/suppliers/:gstin/message` | none | `{ text }`, ready to paste into WhatsApp or email |
| POST | `/api/periods/:id/share` | none | `201 { url, expiresAt }` (30 days) |
| DELETE | `/api/share-links/:id` | none | `204` (revoke) |
| GET | `/api/share/:token` | none, public | read-only report; `404` when expired or revoked |

PDF download = the report page's print stylesheet (browser "Save as PDF"). Free, no server library.

**Tables**
- `ShareLink`: `id` PK, `periodId` FK (cascade), `tokenHash` unique, `expiresAt`, `revokedAt`, `createdAt`

**Frontend:** build `/reconciliations/[id]/report` (Report), `/reports` (Reports), `/share/[token]` (Client view).

## Module 6: AI bill reading (demo) + Review

| Method | Path | Request | Response |
|---|---|---|---|
| POST | `/api/periods/:id/sample-bills` | none | `202`: Gemini reads the built-in sample bills |
| GET | `/api/periods/:id/review` | none | `{ items: [{ rowId, field, value, confidence }] }` |
| PATCH | `/api/purchase-rows/:id` | `{ invoiceNo?, invoiceDate?, taxableValue?, ... }` | `{ row }` |
| POST | `/api/periods/:id/review/done` | none | `202` (re-runs matching) |

Demo only: Gemini (free tier) reads the sample bill images shipped with the app. Users' files are never sent to it.
Low-confidence fields are flagged for review.

**Tables:** adds to `PurchaseBill`: `source` enum(register, ai_bill), `fieldConfidence` jsonb, `needsReview`, `reviewedAt`.

**Frontend:** build `/reconciliations/[id]/review` (Review). `/review` lists what needs review.

## Module 7: Dashboard

| Method | Path | Request | Response |
|---|---|---|---|
| GET | `/api/dashboard` | query `clientId` | `{ client, period, billsChecked, matched, billsToReview, suppliersToContact, safeToClaim, atRisk, recent[] }` (same shape as `SAMPLE` in `frontend/src/lib/sample-data.ts`) |

**Tables:** none. The numbers are computed from Module 3–5 data.

**Frontend:** `/dashboard` shows real numbers. Sample mode (`?sample=1`) stays for visitors.
