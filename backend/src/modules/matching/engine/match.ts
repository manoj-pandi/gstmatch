// The matching engine: purchase bills vs GSTR-2B. Pure and deterministic: the
// same input always gives the same output, and nothing here touches a database.
//
// Passes, strongest first. Each bill and each 2B invoice is used at most once.
//   a. same GSTIN + same invoice number + GST within ₹1     -> matched   (exact)
//   b. same GSTIN + same invoice number, GST differs        -> mismatch  (tax_mismatch)
//   c. same GSTIN + same number ignoring leading zeros      -> matched or mismatch (leading_zeros, medium)
//   d. same PAN, different GSTIN + same invoice number      -> mismatch  (same_pan)
//   e. left in the books -> missing_in_2b; left in GSTR-2B  -> only_in_2b
// "Same invoice number" compares normalised copies (see normalise.ts).
// Repeats of a bill in the books are matched once; the rest are marked duplicates.
// Bills with no invoice number are repeats only when they come from different
// files (the same register uploaded twice) with the same GSTIN, date, taxable
// value and GST; inside one file they could be two real bills, so they stay.
// Amended invoices (b2ba) and credit/debit notes (cdnr) aren't matched yet; they're counted.

import { invoiceFlags, pairFlags, reasons, supplierMessages, taxOf } from "./explain.js";
import { isValidGstin, looseInvoiceNo, normaliseInvoiceNo, panOf } from "./normalise.js";
import type { BookBill, Bucket, EngineInput, EngineResult, Flag, MatchRow, PortalInvoice, Rule, Totals } from "./types.js";

export const ENGINE_VERSION = "1.0.0";

// GST may differ by up to ₹1 (rounding) and still count as the same.
export const TOLERANCE_PAISE = 100;

type Pair = { bill: BookBill; invoice: PortalInvoice; rule: Rule; matched: boolean };

const gstinOf = (value: string | null) => value?.trim().toUpperCase() || null;

// Among several 2B invoices that fit a bill, always pick the same one: the
// closest GST, then the earliest date, then the number, then the file order.
const pickBest = (bill: BookBill, candidates: number[], invoices: PortalInvoice[]) => {
  const billTax = taxOf(bill);
  let best = candidates[0];
  for (const index of candidates.slice(1)) {
    const a = invoices[index];
    const b = invoices[best];
    const gapA = Math.abs(taxOf(a) - billTax);
    const gapB = Math.abs(taxOf(b) - billTax);
    if (
      gapA < gapB ||
      (gapA === gapB && (a.documentDate < b.documentDate || (a.documentDate === b.documentDate && (a.documentNo < b.documentNo || (a.documentNo === b.documentNo && index < best)))))
    ) {
      best = index;
    }
  }
  return best;
};

// One pass: bills (in book order) look for an unused invoice with the same key.
// `accept` says whether the pair counts in this pass. Uses maps, never a loop
// inside a loop over everything, so 20,000 × 20,000 stays fast.
const runPass = (
  bills: BookBill[],
  invoices: PortalInvoice[],
  used: Set<number>,
  pairs: Map<string, Pair>,
  billKey: (bill: BookBill) => string | null,
  invoiceKey: (invoice: PortalInvoice) => string | null,
  accept: (bill: BookBill, invoice: PortalInvoice) => { rule: Rule; matched: boolean } | null,
) => {
  const index = new Map<string, number[]>();
  invoices.forEach((invoice, i) => {
    if (used.has(i)) return;
    const key = invoiceKey(invoice);
    if (key === null) return;
    const list = index.get(key);
    if (list) list.push(i);
    else index.set(key, [i]);
  });

  for (const bill of bills) {
    if (pairs.has(bill.id)) continue;
    const key = billKey(bill);
    if (key === null) continue;
    const candidates = (index.get(key) ?? []).filter((i) => !used.has(i) && accept(bill, invoices[i]) !== null);
    if (candidates.length === 0) continue;
    const chosen = pickBest(bill, candidates, invoices);
    const verdict = accept(bill, invoices[chosen]);
    if (!verdict) continue;
    used.add(chosen);
    pairs.set(bill.id, { bill, invoice: invoices[chosen], ...verdict });
  }
};

const withinTolerance = (bill: BookBill, invoice: PortalInvoice) => Math.abs(taxOf(bill) - taxOf(invoice)) <= TOLERANCE_PAISE;
const atRiskOf = (bookTax: number, portalTax: number) => Math.max(0, bookTax - portalTax);

export const runEngine = ({ month, client, bills: rawBills, invoices: allInvoices }: EngineInput): EngineResult => {
  const bills = [...rawBills].sort((a, b) => a.order - b.order);
  const invoices = allInvoices.filter((invoice) => invoice.section === "b2b");
  const notUsed = {
    b2ba: allInvoices.filter((invoice) => invoice.section === "b2ba").length,
    cdnr: allInvoices.filter((invoice) => invoice.section === "cdnr").length,
  };
  // amended invoices: a bill with one of these numbers gets a note instead of a silent "missing"
  const amended = new Set<string>();
  for (const invoice of allInvoices) {
    if (invoice.section !== "b2ba") continue;
    amended.add(`${invoice.supplierGstin}|${normaliseInvoiceNo(invoice.documentNo)}`);
    if (invoice.originalDocumentNo) amended.add(`${invoice.supplierGstin}|${normaliseInvoiceNo(invoice.originalDocumentNo)}`);
  }

  // ----- duplicates in the books: the first copy is matched, the rest are marked -----
  const firstCopy = new Map<string, BookBill>();
  const duplicateOf = new Map<string, BookBill>();
  for (const bill of bills) {
    const gstin = gstinOf(bill.supplierGstin);
    if (!gstin || !bill.invoiceNo?.trim()) continue;
    const key = `${gstin}|${normaliseInvoiceNo(bill.invoiceNo)}`;
    const first = firstCopy.get(key);
    if (first) duplicateOf.set(bill.id, first);
    else firstCopy.set(key, bill);
  }
  markUnnumberedRepeats(bills, duplicateOf);
  const candidates = bills.filter((bill) => !duplicateOf.has(bill.id) && bill.invoiceNo?.trim());

  // ----- passes a–d -----
  const used = new Set<number>();
  const pairs = new Map<string, Pair>();
  const exactKey = (gstin: string | null, number: string | null) => (gstin && number?.trim() ? `${gstin}|${normaliseInvoiceNo(number)}` : null);

  runPass(candidates, invoices, used, pairs,
    (bill) => exactKey(gstinOf(bill.supplierGstin), bill.invoiceNo),
    (invoice) => exactKey(invoice.supplierGstin, invoice.documentNo),
    (bill, invoice) => (withinTolerance(bill, invoice) ? { rule: "exact", matched: true } : null));

  runPass(candidates, invoices, used, pairs,
    (bill) => exactKey(gstinOf(bill.supplierGstin), bill.invoiceNo),
    (invoice) => exactKey(invoice.supplierGstin, invoice.documentNo),
    () => ({ rule: "tax_mismatch", matched: false }));

  const looseKey = (gstin: string | null, number: string | null) => (gstin && number?.trim() ? `${gstin}|${looseInvoiceNo(number)}` : null);
  runPass(candidates, invoices, used, pairs,
    (bill) => looseKey(gstinOf(bill.supplierGstin), bill.invoiceNo),
    (invoice) => looseKey(invoice.supplierGstin, invoice.documentNo),
    (bill, invoice) => ({ rule: "leading_zeros", matched: withinTolerance(bill, invoice) }));

  const panKey = (gstin: string | null, number: string | null) => {
    const pan = panOf(gstin);
    return pan && number?.trim() ? `${pan}|${normaliseInvoiceNo(number)}` : null;
  };
  runPass(candidates, invoices, used, pairs,
    (bill) => panKey(gstinOf(bill.supplierGstin), bill.invoiceNo),
    (invoice) => panKey(invoice.supplierGstin, invoice.documentNo),
    (bill, invoice) => (gstinOf(bill.supplierGstin) !== invoice.supplierGstin ? { rule: "same_pan", matched: false } : null));

  // ----- build the rows -----
  const rows: MatchRow[] = [];
  const bucketOfBill = new Map<string, Bucket>();

  for (const bill of bills) {
    if (duplicateOf.has(bill.id)) continue; // added after their first copy's row is known
    const pair = pairs.get(bill.id);
    const row = pair ? pairRow(pair, month, client) : missingRow(bill, month, client, amended);
    bucketOfBill.set(bill.id, row.bucket);
    rows.push(row);
  }

  // duplicates sit right after the bills, in book order, under their first copy's bucket
  for (const bill of bills) {
    const first = duplicateOf.get(bill.id);
    if (!first) continue;
    rows.push({
      ...base(bill, null),
      bucket: bucketOfBill.get(first.id) ?? "missing_in_2b",
      rule: "duplicate",
      confidence: "high",
      bookTax: taxOf(bill),
      portalTax: null,
      amountAtRisk: 0,
      counted: false,
      flags: [{ code: "duplicate", text: "Duplicate bill – counted once." }],
      reasonText: bill.invoiceNo?.trim() ? reasons.duplicate(first.sourceRow) : reasons.duplicateNoNumber(first.sourceRow),
      supplierMessage: null,
    });
  }

  invoices.forEach((invoice, i) => {
    if (used.has(i)) return;
    rows.push({
      bucket: "only_in_2b",
      rule: "not_in_books",
      confidence: "high",
      billId: null,
      invoiceId: invoice.id,
      supplierGstin: invoice.supplierGstin,
      supplierName: invoice.supplierName,
      invoiceNo: invoice.documentNo,
      invoiceDate: invoice.documentDate,
      bookTax: null,
      portalTax: taxOf(invoice),
      amountAtRisk: 0,
      counted: true,
      flags: invoiceFlags(invoice, month),
      reasonText: reasons.notInBooks(),
      supplierMessage: null,
    });
  });

  return { rows, totals: totalsOf(rows, pairs, bills.length, invoices.length, notUsed) };
};

// Bills with no invoice number: the first file holding a given bill (same GSTIN,
// date, taxable value and GST) keeps all its copies. In a later file, its n-th
// copy is a repeat of that file's n-th copy, if there is one. So the same
// register uploaded as Excel and CSV counts each bill once, while two real
// identical bills inside one file both stay.
const markUnnumberedRepeats = (bills: BookBill[], duplicateOf: Map<string, BookBill>) => {
  const groups = new Map<string, Map<string, BookBill[]>>(); // key -> file -> copies, in book order
  for (const bill of bills) {
    const gstin = gstinOf(bill.supplierGstin);
    if (bill.invoiceNo?.trim() || !gstin || !bill.invoiceDate) continue;
    const key = `${gstin}|${bill.invoiceDate}|${bill.taxableValue ?? ""}|${taxOf(bill)}`;
    const files = groups.get(key) ?? new Map<string, BookBill[]>();
    groups.set(key, files);
    const copies = files.get(bill.sourceFile) ?? [];
    files.set(bill.sourceFile, copies);
    copies.push(bill);
  }
  for (const files of groups.values()) {
    const [base, ...others] = [...files.values()]; // Map keeps first-seen (book) order
    for (const copies of others) {
      copies.forEach((bill, n) => {
        if (base[n]) duplicateOf.set(bill.id, base[n]);
      });
    }
  }
};

// ---------- rows ----------

const base = (bill: BookBill, invoice: PortalInvoice | null) => ({
  billId: bill.id,
  invoiceId: invoice?.id ?? null,
  supplierGstin: gstinOf(bill.supplierGstin) ?? invoice?.supplierGstin ?? null,
  supplierName: bill.supplierName ?? invoice?.supplierName ?? null,
  invoiceNo: bill.invoiceNo?.trim() || invoice?.documentNo || null,
  invoiceDate: bill.invoiceDate ?? invoice?.documentDate ?? null,
});

const facts = (bill: BookBill, invoice: PortalInvoice | null, month: string, client: EngineInput["client"]) => ({
  client,
  month,
  supplierName: bill.supplierName ?? invoice?.supplierName ?? null,
  invoiceNo: bill.invoiceNo?.trim() || null,
  invoiceDate: bill.invoiceDate ?? invoice?.documentDate ?? null,
  total: bill.total ?? (bill.taxableValue !== null ? bill.taxableValue + taxOf(bill) : null),
  bookTax: taxOf(bill),
});

const pairRow = ({ bill, invoice, rule, matched }: Pair, month: string, client: EngineInput["client"]): MatchRow => {
  const bookTax = taxOf(bill);
  const portalTax = taxOf(invoice);
  const flags = pairFlags(bill, invoice, month, matched);
  const bookNo = bill.invoiceNo?.trim() ?? "";

  if (matched) {
    return {
      ...base(bill, invoice),
      bucket: "matched",
      rule,
      confidence: rule === "exact" ? "high" : "medium",
      bookTax,
      portalTax,
      amountAtRisk: 0,
      counted: true,
      // the leading-zeros reason already says how the numbers differ
      flags: rule === "leading_zeros" ? flags.filter((flag) => flag.code !== "number_written_differently") : flags,
      reasonText: rule === "exact" ? reasons.exact(portalTax) : reasons.leadingZerosMatched(bookNo, invoice.documentNo),
      supplierMessage: null,
    };
  }

  const atRisk = atRiskOf(bookTax, portalTax);
  const bookGstin = gstinOf(bill.supplierGstin) ?? "";
  const reasonText =
    rule === "same_pan"
      ? reasons.samePan(bookGstin, invoice.supplierGstin)
      : rule === "leading_zeros"
        ? reasons.leadingZerosMismatch(bookNo, invoice.documentNo, bookTax, portalTax, atRisk)
        : reasons.taxMismatch(bookTax, portalTax, atRisk);
  const supplierMessage =
    rule === "same_pan"
      ? supplierMessages.samePan(facts(bill, invoice, month, client), bookGstin, invoice.supplierGstin)
      : supplierMessages.taxMismatch(facts(bill, invoice, month, client), portalTax);

  return {
    ...base(bill, invoice),
    bucket: "mismatch",
    rule,
    confidence: rule === "tax_mismatch" ? "high" : "medium",
    bookTax,
    portalTax,
    amountAtRisk: atRisk,
    counted: true,
    flags: rule === "leading_zeros" ? flags.filter((flag) => flag.code !== "number_written_differently") : flags,
    reasonText,
    supplierMessage,
  };
};

const missingRow = (bill: BookBill, month: string, client: EngineInput["client"], amended: Set<string>): MatchRow => {
  const gstin = gstinOf(bill.supplierGstin);
  const flags: Flag[] = [];
  let reasonText = reasons.notIn2b(month);

  if (!bill.invoiceNo?.trim()) {
    flags.push({ code: "no_invoice_number", text: "No invoice number in your books." });
    reasonText = reasons.noInvoiceNo();
  } else if (!isValidGstin(gstin)) {
    flags.push({ code: "invalid_gstin", text: gstin ? `${gstin} isn’t a valid GSTIN.` : "No supplier GSTIN in your books." });
    reasonText = reasons.badGstin(gstin, month);
  }
  if (gstin && bill.invoiceNo?.trim() && amended.has(`${gstin}|${normaliseInvoiceNo(bill.invoiceNo)}`)) {
    flags.push({ code: "amendment_in_2b", text: "An amended invoice (B2BA) with this number is in GSTR-2B." });
    // a valid bill with an amendment in 2B isn't simply "missing": say what we found
    if (flags.length === 1) reasonText = reasons.amended(month);
  }

  const bookTax = taxOf(bill);
  return {
    ...base(bill, null),
    bucket: "missing_in_2b",
    rule: "not_in_2b",
    confidence: "high",
    bookTax,
    portalTax: null,
    amountAtRisk: Math.max(0, bookTax),
    counted: true,
    flags,
    reasonText,
    supplierMessage: supplierMessages.missing(facts(bill, null, month, client)),
  };
};

// ---------- totals ----------

const totalsOf = (rows: MatchRow[], pairs: Map<string, Pair>, billCount: number, invoiceCount: number, notUsed: Totals["notUsed"]): Totals => {
  const counts: Record<Bucket, number> = { matched: 0, mismatch: 0, missing_in_2b: 0, only_in_2b: 0 };
  let safe = 0;
  let atRisk = 0;
  let blocked = 0;
  let duplicates = 0;
  const toContact = new Set<string>();
  const invoiceById = new Map<string, PortalInvoice>();
  for (const pair of pairs.values()) invoiceById.set(pair.invoice.id, pair.invoice);

  for (const row of rows) {
    if (!row.counted) {
      duplicates++;
      continue;
    }
    counts[row.bucket]++;
    atRisk += row.amountAtRisk;
    if (row.bucket === "matched" && row.bookTax !== null && row.portalTax !== null) {
      const claimable = Math.min(row.bookTax, row.portalTax);
      if (row.invoiceId && invoiceById.get(row.invoiceId)?.itcAvailable === false) blocked += claimable;
      else safe += claimable;
    }
    if (row.bucket === "mismatch" || row.bucket === "missing_in_2b") {
      toContact.add(row.supplierGstin ?? row.supplierName ?? row.billId ?? "");
    }
  }

  return {
    counts,
    duplicates,
    billsCompared: billCount,
    invoicesCompared: invoiceCount,
    safeToClaimPaise: safe,
    atRiskPaise: atRisk,
    itcNotAvailablePaise: blocked,
    suppliersToContact: toContact.size,
    notUsed,
  };
};
