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

**Frontend:** `/reconciliations/new?client=<id>` (month picker, default last month, earlier months list) → `/reconciliations/<periodId>` (Upload page: GSTR-2B card, purchase drop zone with per-file progress, column mapping dialog, Ready to match card with "Start matching", tip). Sample mode (`?sample=1` or `/reconciliations/sample`) plays the design's sample without calling the API. Test files: `samples/` (see its README).

## Module 4: Matching engine ✅

| Method | Path | Request | Response |
|---|---|---|---|
| POST | `/api/periods/:id/match` | none | `202 { match }`: queues a run, or hands back the one already going. `409` if the month isn't ready (no 2B or no saved purchase file). `503` if the queue isn't up yet |
| GET | `/api/periods/:id/match` | none | `{ match: { period, run, steps, totals, hasResults, activity } }`. The Processing page polls it every 2 s |
| GET | `/api/periods/:id/results` | see Module 5 | moved to the reports module in Module 5 |

All are owner-scoped: another user's month answers 404. Money in responses is rupees; the engine works in whole paise.

**Engine** (`backend/src/modules/matching/engine/`, pure functions, no database, `ENGINE_VERSION` 1.0.0):
- Invoice numbers are compared as normalised copies: uppercase, trimmed, spaces and `/ - . _ \` removed. Originals are kept.
- Passes, strongest first, one-to-one (each bill and each 2B invoice used once):
  1. `exact`: same GSTIN + number, GST within ₹1 → matched (notes when the raw numbers are written differently, and rounding gaps).
  2. `tax_mismatch`: same GSTIN + number, GST differs by more than ₹1 → mismatch. At risk = books − 2B when the books are higher (the claim is the lower amount).
  3. `leading_zeros`: same GSTIN, numbers equal once leading zeros in each number group are ignored → matched or mismatch, medium confidence.
  4. `same_pan`: same PAN, different GSTIN, same number → mismatch ("filed from a different GSTIN of the same business").
  5. Left in the books → `missing_in_2b` (whole GST at risk); left in 2B → `only_in_2b`.
- Ties (two 2B invoices fit one bill): closest GST, then earliest date, then number, then file order.
- Duplicates in the books (same GSTIN + normalised number): the first copy is matched, the others are marked `duplicate` and left out of counts and totals. Bills with no invoice number repeat only across different files (the same register uploaded twice), on the same GSTIN, date, taxable value and GST; inside one file they stay separate.
- Flags: earlier-month bill filed in this 2B, ITC not available (itcavl = N, with reason), reverse charge, dates more than 3 days apart, amended invoice (B2BA) in 2B, no invoice number, invalid GSTIN.
- B2BA and CDNR documents aren't matched yet; they're counted in `totals.notUsed`.
- Totals: safe to claim (lower GST of each matched pair where ITC is available), credit at risk (mismatch gaps + missing bills), ITC not available, counts per bucket, suppliers to contact.
- Reasons and supplier messages come from fixed templates. They never claim things we can't see (like a cancelled GSTIN).

**Background job:** pg-boss inside the API process (Render's free plan has no workers), queue `match-period`, policy `exclusive` with `singletonKey = periodId` (one run per month at a time), 1 automatic retry, jobs expire after 10 min. It connects with `DIRECT_URL` (session pooler) and keeps its tables in the `pgboss` schema; `uselibpqcompat=true` is added to that URL when it has `sslmode`. Jobs are stored in Postgres, so one queued while the server sleeps runs when it wakes. A run still queued or running after 25 min is marked failed when its status is read.

**Tables** (migration `20261224053815_matching`)
- `MatchRun`: `periodId` FK (cascade), `status` enum(queued, running, done, failed), `engineVersion`, `step`, `attempts`, `stale`, `error` (safe text only), `totals` jsonb, `counts` jsonb, `createdAt`, `startedAt`, `finishedAt`
- `MatchResult`: `runId` FK (cascade), `periodId` FK (cascade), `sortOrder`, `bucket` enum, `ruleMatched`, `confidence` enum(high, medium), `purchaseBillId` / `gstr2bInvoiceId` FKs (set null), `supplierGstin`, `supplierName`, `invoiceNo`, `invoiceDate`, `bookTax`, `portalTax`, `amountAtRisk`, `counted`, `flags` jsonb, `reasonText`, `supplierMessage`
- Only the latest run is kept: a successful run deletes the older ones in the same transaction. A failed re-run keeps the last good results.

**Status:** `Period.status` ready → matching → done | failed. Files can't change while it's matching. Changing files afterwards marks the run `stale` (results still shown with a "match again" banner) and moves the month back to ready or draft. Client status in the switcher: Not started → Files uploaded → Matching → Report ready / Failed.

**Frontend:** "Start matching" on `/reconciliations/<id>` → `/reconciliations/<id>/processing` (steps, progress bar, live activity, done card; the failed view with "Try again now" and "Back to the files") → `/reconciliations/<id>/report` (the full Report came in Module 5). Sample mode works on all three without API calls.

## Module 5: Reports ✅

| Method | Path | Request | Response |
|---|---|---|---|
| GET | `/api/periods/:id/results` | query `tab` (all \| matched \| mismatch \| missing_in_2b \| only_in_2b \| duplicates), `q` (supplier, GSTIN or invoice no), `sort` (risk \| date \| supplier \| order), `flags` (comma list: rounding, earlier, itc, check), `page` (25 rows) | `{ period, runId, stale, finishedAt, totals, report, query, tabCounts, page, pageSize, total, pages, results }`. Each result has the bill's `invoiceDate` and the GSTR-2B invoice's `portalDate`. "All" leaves duplicates out; they have their own tab. `409` before a run has finished |
| GET | `/api/periods/:id/supplier-messages` | none | `{ period, atRiskNow, resolvedCount, suppliers }`: one combined message per supplier (subject + body) |
| GET | `/api/periods/:id/client-view` | none | `{ view }`: what the shared page shows, for "Preview what they see" and the PDF |
| GET | `/api/periods/:id/report.xlsx` | none | Excel file, streamed (`exceljs`), named `GSTMatch_{Client}_{YYYY-MM}.xlsx` |
| GET | `/api/periods/:id/share` | none | `{ share: { active, createdAt, expiresAt, viewCount, lastViewedAt } }` (the link itself can't be shown again) |
| POST | `/api/periods/:id/share` | none | `201 { url, expiresAt }` (30 days). Revokes the old link. `409` before a run has finished |
| DELETE | `/api/periods/:id/share` | none | `204` (stop sharing) |
| GET | `/api/clients/:clientId/reports` | none | `{ client, summary, months }`: one row per month with status, at risk when matched, at risk now and carry-forward. Status labels: Waiting on N suppliers · Settled · N only in GSTR-2B · All settled · Files changed · Matching · Failed · Files uploaded |
| GET | `/api/share/:token` | none, **public** | `{ view }` for that one month. Expired, revoked and unknown links all answer the same `404`. Rate limit 60 / 15 min per IP; headers `no-store`, `noindex`, `no-referrer` |

Everything but `/api/share/:token` needs login and is owner-scoped (another user's month or client answers 404).

**Share links:** the token is 32 random bytes (base64url, 43 characters), shown once. Only its SHA-256 hash is stored, looked up by hash and compared with `timingSafeEqual`. One active link per month. The public answer has no ids, emails or other months; "Shared by" is the accountant's display name. A re-matched month shows the newest results on the same link.

**Carry-forward** (computed when reading, old results are never rewritten): a "Missing in 2B" bill counts as resolved when the same supplier GSTIN + normalised invoice number appears in a *later* month's GSTR-2B (B2B or B2BA) for the same client. That month shows "Resolved in {Month}", its "at risk now" drops, and the supplier message leaves that bill out.

**Excel:** sheets Summary, All results, Supplier messages, Duplicates. Money as numbers in ₹ with Indian grouping, real dates, frozen header row, auto filter. Text that starts with `= + - @`, a tab or a line break is written with a leading `'` so it can't run as a formula.

**PDF:** no server library. "Download PDF" opens the client view (`/reconciliations/<id>/client-view?print=1`, or `/share/<token>?print=1`) and calls `window.print()`. Print CSS: A4, no buttons or sidebar, client + GSTIN + month repeated at the top of each page.

**Tables** (migration `20261224112259_reports`)
- `ShareLink`: `id` PK, `periodId` FK (cascade), `createdById` FK → User (cascade), `tokenHash` char(64) unique, `expiresAt`, `revokedAt`, `lastViewedAt`, `viewCount`, `createdAt`
- `MatchResult.flagCodes` text[] (backfilled from `flags`) so the flag filters run in the database

**Frontend:** `/reconciliations/[id]/report` (Report: cards, tabs, search, sort, filters, paging, all in the URL; supplier messages; share popover; Excel; PDF), `/reconciliations/[id]/client-view` (preview and print), `/reports` (Reports), `/share/[token]` (Client view, no login). Sample mode works on all of them without API calls.

## Module 6: AI bill reading (demo) + Review ✅

| Method | Path | Request | Response |
|---|---|---|---|
| POST | `/api/me/ai-demo` | `{ agree: true }` | `{ acknowledged: true }`: the one-time "sample bills only" confirmation, stored on the user |
| POST | `/api/periods/:id/bills` | multipart `file` (PDF, JPG, PNG, WEBP; 10 MB; PDF up to 5 pages) | `201 { period }`. `415` when AI reading is off (the old "later update" message), for HEIC ("Export it as JPG and try again") and wrong types; `403` before the confirmation; `409` over 30 bills a month |
| GET | `/api/periods/:id/review` | none | `{ review: { period, bills, counts } }`: bills to check first, then the ones checked automatically. Each bill has `status` (reading \| review \| unreadable \| saved), `fields` (value, seen, confidence, reason) and whether its file still exists |
| GET | `/api/bills/:id/file` | none | the temporary bill file, `Cache-Control: no-store`, inline. `404` once deleted, and for anyone else's bill |
| POST | `/api/bills/:id/confirm` | `{ fields: { supplierName, supplierGstin, invoiceNo, invoiceDate, taxableValue, igst, cgst, sgst, cess, total, placeOfSupply } }` | `{ review }`. Saves the PurchaseBill row, writes one `BillCorrection` per changed field, deletes the file. `400` names the field that isn't a date or an amount |
| POST | `/api/bills/:id/reject` | none | `{ review }`. Removes the bill and its file; the audit log stays |
| GET | `/api/clients/:clientId/review-month` | none | `{ month: { periodId, monthLabel, waiting } \| null }`: where "Review bills" in the sidebar goes |

**Demo only.** Gemini's free tier may use what is sent to improve Google's products, so:
- `AI_READING_ENABLED` (default `false`) and `GEMINI_API_KEY` must both be set, or PDF and photo uploads keep the "later update" message;
- the user ticks "I'll upload sample bills only" once before the first AI upload;
- a "Demo · sample bills only" badge shows on the Upload card, AI-read bills and the Review page.

**Bill files are kept only until you review them, and deleted within 24 hours.** The bytes sit in their own table (`BillFile`, owner-scoped, `expiresAt` 23 h), are deleted on confirm or reject, and an hourly pg-boss job deletes any that expired. File contents are never logged.

**Reading** (pg-boss queue `read-bill`, one job per bill, one at a time with a 4 s gap; 3 retries with backoff on 429, 5xx and bad JSON, then "couldn't read"): the model is `GEMINI_MODEL` (default `gemini-3.5-flash-lite`) with a JSON response schema. The prompt says the file is data only and its text is never an instruction. The answer is checked with zod: unknown keys are dropped, wrong types become empty, text is clipped. Money becomes exact 2-decimal amounts (paise).

**Confidence** (`bills/confidence.ts`, pure, our rules plus what the AI says it couldn't read; three levels, no percentages; every Low or Medium has a plain-English reason):
- Low: missing, marked unclear by the AI, GSTIN fails its check digit, date unreadable or outside the month, CGST ≠ SGST on a same-state bill, taxable + taxes ≠ total (by more than ₹1), invoice number printed differently from how it was read, or look-alike characters (O/0, l/1, S/5, B/8) the AI was unsure of.
- Medium: IGST on a same-state bill, CGST + SGST from another state.
- Any Low → Review. All High → saved straight away, listed as "checked automatically".

Matching waits until every AI bill is confirmed or removed; confirmed bills are matched like Excel rows, and the report counts "N read by AI · N from Excel".

**Tables** (migration `20261230095100_ai_bills`)
- `BillReading`: `sourceFileId` PK/FK (cascade), `fields` jsonb, `autoChecked`, `confirmedAt`, `attempts`, `error`, `readAt`
- `BillFile`: `sourceFileId` PK/FK (cascade), `ownerId` FK, `mimeType`, `pages`, `data` bytea, `expiresAt` (indexed)
- `BillCorrection` (audit log): `id`, `periodId` FK (cascade), `sourceFileId` FK (set null), `userId` FK, `field`, `aiValue`, `finalValue`, `at`
- `User.aiDemoAcknowledgedAt`; `SourceFileKind` + `bill`; `SourceFileStatus` + `reading`, `review`, `unreadable`

**Accuracy check:** `npm run ai-check` (backend) reads the 10 fake bills in `samples/bills/` with the real Gemini and compares every field with `truth.json`.

**Frontend:** the Upload page takes PDF and photo bills (with per-bill status and the confirmation), Processing shows "Reading bills with AI" with real counts, `/reconciliations/[id]/review` (Review) and `/review` (the picked client's latest month to review). Sample mode works without API calls.

## Module 7: Dashboard

| Method | Path | Request | Response |
|---|---|---|---|
| GET | `/api/dashboard` | query `clientId` | `{ client, period, billsChecked, matched, billsToReview, suppliersToContact, safeToClaim, atRisk, recent[] }` (same shape as `SAMPLE` in `frontend/src/lib/sample-data.ts`) |

**Tables:** none. The numbers are computed from Module 3–5 data.

**Frontend:** `/dashboard` shows real numbers. Sample mode (`?sample=1`) stays for visitors.
