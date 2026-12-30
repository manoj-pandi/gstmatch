# Sample files (fake data)

Test files for the Upload page (Module 3) and the matching engine (Module 4).
**Everything here is made up.** The businesses don't exist. The GSTINs have a correct
check digit so they pass validation, but the PAN inside each one starts with `ZZ`.

Made by `backend/scripts/makeSamples.ts`. To make them again: `cd backend; npm run samples`.

## Use them with this client

| | |
|---|---|
| Client name | anything, e.g. Acme Traders |
| Client GSTIN | `27AAPFU0939F1ZV` (Maharashtra) |
| Month | November 2026 (and December 2026 for the carry-forward check) |

## Files

| File | What it is |
|---|---|
| `gstr2b-nov-2026.json` | GSTR-2B in the portal's JSON layout. 22 documents from 13 suppliers (b2b 20, b2ba 1, cdnr 1), plus 1 ISD document that we don't read yet. Total ITC ₹2,10,321. |
| `gstr2b-nov-2026.xlsx` | The same GSTR-2B as a portal-style Excel file: Read me, ITC Available, B2B, B2BA, B2B-CDNR and ISD sheets with two-row merged headings. Gives the same numbers as the JSON. |
| `purchase-register-nov-2026.xlsx` | The client's purchase register: 24 bills. Two title rows, headings in row 4, dd/mm/yyyy date cells, and a blank row after the 12th bill. |
| `purchase-register-nov-2026.csv` | The same 24 bills as CSV. A title line, amounts written as `"1,23,456.00"`, dd/mm/yyyy text dates, and one blank line. |
| `gstr2b-dec-2026.json` | December 2026 GSTR-2B (period 122026): 4 invoices. Three are December bills, and one is Larkspur's **LL/2026/802** (dated 22-11-2026), which was missing from November's 2B and was filed late. |
| `purchase-register-dec-2026.csv` | December's books: the 3 December bills. |

> GSTR-2B Excel import is based on the portal's known layout; JSON is the recommended format.

The register's column names differ from ours on purpose (`Party GSTIN/UIN`, `Bill No.`, `Bill Date`,
`Assessable Value`, `IGST Amt`, `Bill Amount` …), so the column check has something to do.

## Suppliers

| | GSTIN | Name |
|---|---|---|
| A | 27ZZAFZ1001K1ZB | Zentrix Paint House |
| B | 27ZZBFQ2002L1ZE | Quillon Steel Traders |
| C | 29ZZCCB3003M1ZP | Brightwick Cement Co |
| D | 27ZZDFN4004N1Z5 | Novaloom Textiles |
| E | 33ZZEFT5005P1ZY | Tarnell Hardware Supply |
| F | 27ZZFCO6006Q1ZW | Ombrel Electricals |
| G | 24ZZGFV7007R1ZJ | Velmora Plywood |
| H | 27ZZHFK8008S1ZI | Kestral Pipes & Fittings |
| I | 27ZZIFL9009T1ZB | Larkspur Logistics |
| J | 27ZZJCP1010U1ZX | Pinecrest Packaging |
| K | 07ZZKFI1111V1ZV | Ironvale Fasteners |
| L | 27ZZLFS1212W1ZE | Saffronfield Agencies |
| M | 27ZZMCG1313X1ZR | Glimmer Glass Works |
| N | 27ZZNFN1414Y1Z9 | Northwind Tools Mart |
| O | 27ZZOFT1515Z1ZY | Tamarind Office Supplies (only in the books, with a typo in the GSTIN) |

## Cases built in

**Module 4 (matching):**

| Case | Where |
|---|---|
| Exact matches | most bills, e.g. ZPH/26-27/0311, BWC-7781, OE/4410 |
| Same invoice, written differently | 2B `INV/2026/0412` vs books `INV-2026-0412`; 2B `0098` vs books `98` |
| ₹0.40 rounding gap | NT/1189: the books have CGST and SGST ₹1,372.70 each, the 2B has ₹1,372.50 each |
| Wrong tax amount | THS-2026-131: books IGST ₹5,040 (12%), 2B ₹7,560 (18%) |
| Missing in 2B (supplier hasn't filed) | Larkspur LL/2026/771 and LL/2026/802 |
| Only in 2B (not in the books) | KPF-3321 (Kestral), and credit note CN-0007 (Ombrel) |
| October bill filed in November | PP-0998, dated 28-10-2026, in the November 2B |
| Amended invoice (b2ba) | GG/1102A, which replaces GG/1102 |
| ITC not available | SA/889 (reason P) |

How the engine handles them (`cd backend; npm run sample-check` prints the table; `tests/sampleCheck.test.ts` checks it):
- Expected: 18 matched, 1 mismatch, 5 missing in 2B, 1 only in 2B (24 bills, 20 B2B invoices).
- Credit note CN-0007 isn't matched yet: it's counted as "not used yet", not as only in 2B.
- GG/1102A: amendments (B2BA) aren't matched yet, so the bill shows as missing in 2B with a note that an amended invoice with this number is in GSTR-2B.
- TOS-404 (invalid GSTIN) and the bill with no invoice number show as missing in 2B, each with a note saying why.
- Uploading the register twice (Excel **and** CSV) must not change anything: every repeat is marked "Duplicate bill – counted once" (24 of them), so the totals stay 18/1/5/1, ₹1,96,155 safe to claim and ₹9,864 at risk. Bills with an invoice number repeat on supplier GSTIN + invoice number. The Zentrix bill with no invoice number (29/11/2026, GST ₹1,134) repeats only across *different* files, on the same GSTIN, date, taxable value and GST; two such bills inside one file are both kept, since they could be two real bills.

**Module 5 (carry-forward).** Upload and match November (2B JSON + register), then December (`gstr2b-dec-2026.json` + `purchase-register-dec-2026.csv`):
- December: 3 matched, 1 only in 2B (LL/2026/802 isn't in December's books; it's November's bill).
- November: LL/2026/802 was missing in 2B (GST ₹1,530). It is now in December's 2B, so it shows "Found in December 2026" and counts as resolved.
- November's "at risk when matched" stays ₹9,864; "at risk now" drops to ₹8,334. Larkspur's supplier message only asks about LL/2026/771.
- Reports page: Nov "Waiting on 5 suppliers" with "₹1,530 resolved in December", Dec "Report ready"; header cards: won back ₹1,530, still at risk ₹8,334.
- `backend/tests/reports.test.ts` checks all of this.

**Module 3 (row warnings).** Exactly 3 rows get a warning (xlsx rows 19, 28, 29; csv rows 17, 26, 27):
- PP-0998 is dated outside November 2026.
- TOS-404 has an invalid supplier GSTIN (wrong last character).
- One Zentrix bill has no invoice number.

## Bills for AI reading (Module 6, demo only)

`samples/bills/` has 10 **fake** bills to Acme Traders (27AAPFU0939F1ZV) for November 2026, built by `cd backend; npm run bills`. Every business is made up; the GSTINs pass the check digit but their PANs start with "ZZ". `truth.json` holds what each bill really says.

| File | What it tests |
|---|---|
| `01-kestral-KPF-3321.pdf` | Clean PDF. In the November 2B but not in the register, so confirming it turns "only in 2B" into a match. |
| `02-novaloom-NT-5530.pdf` | Clean PDF, two items, 5% GST. |
| `03-ironvale-IF-2290-igst.pdf` | Supplier in Delhi: IGST, not CGST + SGST. |
| `04-pinecrest-PC-0871-wrong-total.pdf` | The bill's own total is ₹100 too high (₹8,388; ₹8,288 is right). The total check marks it Low. |
| `05-glimmer-GGW-4417-smudged.png` | Photo-like PNG with an ink smudge over the end of the invoice number. |
| `06-northwind-NTM-1186-rotated.png` | Photo-like PNG, turned about 4° and slightly blurred. |
| `07-tamarind-TOS-7702-blurry.jpg` | Blurry JPG on beige "paper". |
| `08-saffronfield-SA-0912-two-pages.pdf` | Two pages: items on page 1, tax and total on page 2. |
| `09-brightwick-BWC-7904-igst.webp` | WEBP, faded print, Karnataka supplier, IGST at 28%. |
| `10-velmora-VP-1O05-lookalike.pdf` | Invoice number with a capital O between digits (VP-1O05), easy to read as zero. |

`cd backend; npm run ai-check` sends these to the real Gemini (needs `GEMINI_API_KEY`) and prints, field by field, how many were read right and how many of the wrong ones were flagged for review. Bill files are kept only until you review them, and deleted within 24 hours.
