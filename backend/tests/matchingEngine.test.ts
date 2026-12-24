import { describe, expect, it } from "vitest";
import { inr } from "../src/modules/matching/engine/explain.js";
import { runEngine, TOLERANCE_PAISE } from "../src/modules/matching/engine/match.js";
import { looseInvoiceNo, normaliseInvoiceNo } from "../src/modules/matching/engine/normalise.js";
import type { BookBill, EngineInput, PortalInvoice } from "../src/modules/matching/engine/types.js";

// Fake but valid-checksum GSTINs. A and A2 share a PAN (same business, two states).
const A = "27AAPFU0939F1ZV";
const A2 = "29AAPFU0939F1ZR";
const B = "29AAGCB7383J1Z4";
const CLIENT = { name: "Acme Traders", gstin: "27AABCU9603R1ZN" };
const MONTH = "2026-11";

let seq = 0;
const bill = (over: Partial<BookBill> = {}): BookBill => {
  seq++;
  return {
    id: `b${seq}`,
    order: seq,
    sourceFile: "f1",
    sourceRow: seq + 1,
    supplierGstin: A,
    supplierName: "Sun Supplies",
    invoiceNo: "INV-001",
    invoiceDate: "2026-11-05",
    taxableValue: 100_000_00,
    igst: 18_000_00,
    cgst: 0,
    sgst: 0,
    cess: 0,
    total: 118_000_00,
    ...over,
  };
};

const invoice = (over: Partial<PortalInvoice> = {}): PortalInvoice => {
  seq++;
  return {
    id: `i${seq}`,
    section: "b2b",
    supplierGstin: A,
    supplierName: "SUN SUPPLIES",
    documentNo: "INV-001",
    documentDate: "2026-11-05",
    originalDocumentNo: null,
    reverseCharge: false,
    itcAvailable: true,
    itcReason: null,
    taxableValue: 100_000_00,
    igst: 18_000_00,
    cgst: 0,
    sgst: 0,
    cess: 0,
    invoiceValue: 118_000_00,
    ...over,
  };
};

const run = (bills: BookBill[], invoices: PortalInvoice[]) => runEngine({ month: MONTH, client: CLIENT, bills, invoices } satisfies EngineInput);

describe("invoice number normalising", () => {
  it("removes case, spaces and separators but keeps leading zeros", () => {
    expect(normaliseInvoiceNo(" inv/2026/001 ")).toBe("INV2026001");
    expect(normaliseInvoiceNo("INV-2026-001")).toBe("INV2026001");
    expect(normaliseInvoiceNo("inv_2026.001\\a")).toBe("INV2026001A");
    expect(normaliseInvoiceNo("INV-2026-1")).not.toBe(normaliseInvoiceNo("INV-2026-001"));
  });

  it("the loose form drops leading zeros in each number group", () => {
    expect(looseInvoiceNo("INV-2026-001")).toBe(looseInvoiceNo("inv/2026/1"));
    expect(looseInvoiceNo("A-0")).toBe("A0");
    expect(looseInvoiceNo("INV-100")).not.toBe(looseInvoiceNo("INV-1"));
  });
});

describe("rule a: exact", () => {
  it("matches the same GSTIN + number + tax", () => {
    const { rows, totals } = run([bill()], [invoice()]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ bucket: "matched", rule: "exact", confidence: "high", amountAtRisk: 0 });
    expect(totals.counts).toEqual({ matched: 1, mismatch: 0, missing_in_2b: 0, only_in_2b: 0 });
    expect(totals.safeToClaimPaise).toBe(18_000_00);
  });

  it("notes when the raw numbers are written differently", () => {
    const { rows } = run([bill({ invoiceNo: "INV/2026/001" })], [invoice({ documentNo: "INV-2026-001" })]);
    expect(rows[0]).toMatchObject({ bucket: "matched", rule: "exact" });
    expect(rows[0].flags.map((f) => f.code)).toContain("number_written_differently");
  });

  it.each([
    [99, "matched", "exact"],
    [100, "matched", "exact"],
    [101, "mismatch", "tax_mismatch"],
  ])("a tax gap of %i paise is %s", (gap, bucket, rule) => {
    const { rows } = run([bill({ igst: 18_000_00 + gap })], [invoice()]);
    expect(rows[0]).toMatchObject({ bucket, rule });
  });

  it("flags a rounding gap within ₹1 and claims the lower amount", () => {
    const { rows, totals } = run([bill({ igst: 18_000_40 })], [invoice()]);
    expect(rows[0].flags.map((f) => f.code)).toContain("rounding");
    expect(totals.safeToClaimPaise).toBe(18_000_00);
    expect(TOLERANCE_PAISE).toBe(100);
  });

  it("compares the GSTIN case-insensitively and ignores spaces around it", () => {
    const { rows } = run([bill({ supplierGstin: ` ${A.toLowerCase()} ` })], [invoice()]);
    expect(rows[0].bucket).toBe("matched");
  });
});

describe("rule b: tax mismatch", () => {
  it("puts the gap at risk when the books claim more than 2B", () => {
    const { rows, totals } = run([bill({ igst: 20_000_00 })], [invoice()]);
    expect(rows[0]).toMatchObject({ bucket: "mismatch", rule: "tax_mismatch", confidence: "high", bookTax: 20_000_00, portalTax: 18_000_00, amountAtRisk: 2_000_00 });
    expect(rows[0].supplierMessage).toContain("INV-001");
    expect(rows[0].supplierMessage).toContain(CLIENT.gstin);
    expect(totals.atRiskPaise).toBe(2_000_00);
    expect(totals.suppliersToContact).toBe(1);
    expect(totals.safeToClaimPaise).toBe(0);
  });

  it("nothing is at risk when the books are lower than 2B", () => {
    const { rows } = run([bill({ igst: 10_000_00 })], [invoice()]);
    expect(rows[0]).toMatchObject({ bucket: "mismatch", amountAtRisk: 0 });
  });
});

describe("rule c: leading zeros", () => {
  it("matches 001 vs 1 with medium confidence and says so", () => {
    const { rows } = run([bill({ invoiceNo: "INV-001" })], [invoice({ documentNo: "INV-1" })]);
    expect(rows[0]).toMatchObject({ bucket: "matched", rule: "leading_zeros", confidence: "medium" });
    expect(rows[0].reasonText).toMatch(/leading zero/i);
  });

  it("with a tax gap it is a mismatch", () => {
    const { rows } = run([bill({ invoiceNo: "INV-001", igst: 19_000_00 })], [invoice({ documentNo: "INV-1" })]);
    expect(rows[0]).toMatchObject({ bucket: "mismatch", rule: "leading_zeros", confidence: "medium", amountAtRisk: 1_000_00 });
  });

  it("an exact match wins over a leading-zeros match", () => {
    const loose = invoice({ documentNo: "INV-1" });
    const exact = invoice({ documentNo: "INV-001" });
    const { rows } = run([bill()], [loose, exact]);
    expect(rows[0]).toMatchObject({ rule: "exact", invoiceId: exact.id });
    expect(rows.find((r) => r.invoiceId === loose.id)?.bucket).toBe("only_in_2b");
  });
});

describe("rule d: same PAN, different GSTIN", () => {
  it("is a mismatch naming both GSTINs", () => {
    const { rows } = run([bill({ supplierGstin: A })], [invoice({ supplierGstin: A2 })]);
    expect(rows[0]).toMatchObject({ bucket: "mismatch", rule: "same_pan", confidence: "medium" });
    expect(rows[0].reasonText).toContain(A);
    expect(rows[0].reasonText).toContain(A2);
    expect(rows[0].supplierMessage).toContain(A2);
  });

  it("a different PAN never matches", () => {
    const { rows } = run([bill({ supplierGstin: A })], [invoice({ supplierGstin: B })]);
    expect(rows.map((r) => r.bucket).sort()).toEqual(["missing_in_2b", "only_in_2b"]);
  });
});

describe("rule e: left over", () => {
  it("a bill not in 2B is missing, with the whole tax at risk and a supplier message", () => {
    const { rows, totals } = run([bill()], []);
    expect(rows[0]).toMatchObject({ bucket: "missing_in_2b", rule: "not_in_2b", amountAtRisk: 18_000_00, portalTax: null });
    expect(rows[0].supplierMessage).toContain("INV-001");
    expect(rows[0].supplierMessage).toContain("Acme Traders");
    expect(totals.atRiskPaise).toBe(18_000_00);
  });

  it("an invoice not in the books is only in 2B, with no supplier message", () => {
    const { rows, totals } = run([], [invoice()]);
    expect(rows[0]).toMatchObject({ bucket: "only_in_2b", rule: "not_in_books", supplierMessage: null, bookTax: null });
    expect(totals.atRiskPaise).toBe(0);
    expect(totals.suppliersToContact).toBe(0);
  });

  it("a bill with no invoice number is never matched and says why", () => {
    const { rows } = run([bill({ invoiceNo: "  " })], [invoice()]);
    expect(rows[0].bucket).toBe("missing_in_2b");
    expect(rows[0].flags.map((f) => f.code)).toContain("no_invoice_number");
  });

  it("a bill with an invalid GSTIN is flagged", () => {
    const { rows } = run([bill({ supplierGstin: "27AAPFU0939F1ZX" })], []);
    expect(rows[0].flags.map((f) => f.code)).toContain("invalid_gstin");
  });

  it("never claims a GSTIN is cancelled", () => {
    const { rows } = run([bill(), bill({ invoiceNo: "X-9", supplierGstin: B }), bill({ supplierGstin: "27AAPFU0939F1ZX", invoiceNo: "Y" })], [invoice({ documentNo: "Z" })]);
    for (const row of rows) {
      expect(`${row.reasonText} ${row.supplierMessage ?? ""}`).not.toMatch(/cancel/i);
    }
  });
});

describe("one-to-one", () => {
  it("two identical bills can't both use one 2B invoice", () => {
    // different suppliers' numbers so they're not duplicates; both point at one invoice via PAN
    const first = bill({ supplierGstin: A, invoiceNo: "INV-001" });
    const second = bill({ supplierGstin: A2, invoiceNo: "INV-001" });
    const { rows } = run([first, second], [invoice({ supplierGstin: A })]);
    const used = rows.filter((r) => r.invoiceId !== null);
    expect(used).toHaveLength(1);
    expect(used[0].billId).toBe(first.id);
    expect(rows.find((r) => r.billId === second.id)?.bucket).toBe("missing_in_2b");
  });

  it("each 2B invoice and each bill appears in exactly one row", () => {
    const bills = [bill({ invoiceNo: "1" }), bill({ invoiceNo: "2" }), bill({ invoiceNo: "3", igst: 1 })];
    const invoices = [invoice({ documentNo: "1" }), invoice({ documentNo: "3" }), invoice({ documentNo: "4" })];
    const { rows } = run(bills, invoices);
    const billIds = rows.map((r) => r.billId).filter(Boolean);
    const invoiceIds = rows.map((r) => r.invoiceId).filter(Boolean);
    expect(new Set(billIds).size).toBe(billIds.length);
    expect(new Set(invoiceIds).size).toBe(invoiceIds.length);
    expect(billIds.sort()).toEqual(bills.map((b) => b.id).sort());
    expect(invoiceIds.sort()).toEqual(invoices.map((i) => i.id).sort());
  });
});

describe("deterministic choice", () => {
  it("a bill fitting two 2B invoices takes the closest GST, whatever the input order", () => {
    // same normalised number (INV-001 and INV/001) from the same supplier
    const far = invoice({ documentNo: "INV/001", igst: 17_999_50 });
    const near = invoice({ documentNo: "INV-001", igst: 18_000_10 });
    const one = run([bill()], [far, near]);
    const two = run([bill()], [near, far]);
    expect(one.rows[0].invoiceId).toBe(near.id);
    expect(two.rows[0].invoiceId).toBe(near.id);
  });

  it("with equal GST it takes the earlier date", () => {
    const late = invoice({ documentNo: "INV/001", documentDate: "2026-11-20" });
    const early = invoice({ documentNo: "INV-001", documentDate: "2026-11-02" });
    expect(run([bill()], [late, early]).rows[0].invoiceId).toBe(early.id);
    expect(run([bill()], [early, late]).rows[0].invoiceId).toBe(early.id);
  });

  it("the same input always gives the same output", () => {
    const bills = [bill({ invoiceNo: "A1" }), bill({ invoiceNo: "A2", igst: 1 }), bill({ invoiceNo: "A3" })];
    const invoices = [invoice({ documentNo: "A1" }), invoice({ documentNo: "a-2" }), invoice({ documentNo: "Z" })];
    expect(run(bills, invoices)).toEqual(run(bills, invoices));
  });
});

describe("duplicates in the books", () => {
  it("matches the first copy and marks the others, outside the totals", () => {
    const first = bill({ invoiceNo: "INV/001" });
    const again = bill({ invoiceNo: "inv-001" });
    const { rows, totals } = run([again, first].sort((a, b) => b.order - a.order), [invoice()]);
    const firstRow = rows.find((r) => r.billId === first.id);
    const dupRow = rows.find((r) => r.billId === again.id);
    expect(firstRow).toMatchObject({ bucket: "matched", counted: true });
    expect(dupRow).toMatchObject({ rule: "duplicate", counted: false, bucket: "matched", amountAtRisk: 0 });
    expect(dupRow?.reasonText).toMatch(/duplicate/i);
    expect(totals.counts.matched).toBe(1);
    expect(totals.duplicates).toBe(1);
    expect(totals.safeToClaimPaise).toBe(18_000_00);
  });

  it("duplicate missing bills add no extra risk", () => {
    const { totals } = run([bill(), bill()], []);
    expect(totals.counts.missing_in_2b).toBe(1);
    expect(totals.atRiskPaise).toBe(18_000_00);
  });
});

describe("flags", () => {
  it("an earlier-month bill filed in this 2B says to claim it this month", () => {
    const { rows } = run([bill({ invoiceDate: "2026-10-28" })], [invoice({ documentDate: "2026-10-28" })]);
    const flag = rows[0].flags.find((f) => f.code === "earlier_month");
    expect(flag?.text).toBe("October bill filed in November 2026: claim it this month.");
  });

  it("itcavl = N is noted with its reason and kept out of safe to claim", () => {
    const { rows, totals } = run([bill()], [invoice({ itcAvailable: false, itcReason: "P" })]);
    expect(rows[0].bucket).toBe("matched");
    expect(rows[0].flags.find((f) => f.code === "itc_not_available")?.text).toContain("portal reason: P");
    expect(totals.safeToClaimPaise).toBe(0);
    expect(totals.itcNotAvailablePaise).toBe(18_000_00);
  });

  it("reverse charge is noted", () => {
    const { rows } = run([], [invoice({ reverseCharge: true })]);
    expect(rows[0].flags.map((f) => f.code)).toContain("reverse_charge");
  });

  it("dates more than 3 days apart on a match are noted", () => {
    const close = run([bill({ invoiceDate: "2026-11-08" })], [invoice()]);
    const far = run([bill({ invoiceDate: "2026-11-09" })], [invoice()]);
    expect(close.rows[0].flags.map((f) => f.code)).not.toContain("date_differs");
    expect(far.rows[0].flags.map((f) => f.code)).toContain("date_differs");
  });
});

describe("amendments and notes", () => {
  it("b2ba and cdnr aren't matched, only counted", () => {
    const { rows, totals } = run([], [invoice({ section: "b2ba" }), invoice({ section: "cdnr" }), invoice({ section: "cdnr" })]);
    expect(rows).toHaveLength(0);
    expect(totals.notUsed).toEqual({ b2ba: 1, cdnr: 2 });
    expect(totals.invoicesCompared).toBe(0);
  });

  it("a bill with an amended invoice in 2B is flagged to check by hand", () => {
    const { rows } = run([bill({ invoiceNo: "GG/1102A" })], [invoice({ section: "b2ba", documentNo: "GG/1102B", originalDocumentNo: "GG/1102A" })]);
    expect(rows[0].bucket).toBe("missing_in_2b");
    expect(rows[0].flags.map((f) => f.code)).toContain("amendment_in_2b");
    expect(rows[0].reasonText).toMatch(/amended/i);
  });
});

describe("empty input and money", () => {
  it("no bills and no invoices gives zero everything", () => {
    const { rows, totals } = run([], []);
    expect(rows).toEqual([]);
    expect(totals).toMatchObject({ counts: { matched: 0, mismatch: 0, missing_in_2b: 0, only_in_2b: 0 }, safeToClaimPaise: 0, atRiskPaise: 0, suppliersToContact: 0, duplicates: 0 });
  });

  it("totals stay whole paise", () => {
    const bills = Array.from({ length: 30 }, (_, n) => bill({ invoiceNo: `P${n}`, igst: 333, cgst: 1, sgst: 1, cess: 7 }));
    const invoices = bills.filter((_, n) => n % 3).map((b) => invoice({ documentNo: b.invoiceNo ?? "", igst: 300, cgst: 1, sgst: 1, cess: 7 }));
    const { totals } = run(bills, invoices);
    for (const value of [totals.safeToClaimPaise, totals.atRiskPaise, totals.itcNotAvailablePaise]) {
      expect(Number.isInteger(value)).toBe(true);
    }
    // 10 missing × 342 + 20 matched-within-₹1? no: 342 vs 309 is 33 paise, within ₹1 -> matched
    expect(totals.counts.matched).toBe(20);
    expect(totals.safeToClaimPaise).toBe(20 * 309);
    expect(totals.atRiskPaise).toBe(10 * 342);
  });

  it("formats rupees with Indian grouping from paise", () => {
    expect(inr(12345678)).toBe("₹1,23,456.78");
    expect(inr(1234500)).toBe("₹12,345");
    expect(inr(40)).toBe("₹0.40");
  });
});

describe("duplicates with no invoice number", () => {
  const unnumbered = (file: string, over: Partial<BookBill> = {}) => bill({ invoiceNo: null, sourceFile: file, invoiceDate: "2026-11-29", taxableValue: 6_300_00, igst: 1_134_00, ...over });

  it("the same bill in two files is counted once, with the duplicate note", () => {
    const excel = unnumbered("excel");
    const csv = unnumbered("csv");
    const { rows, totals } = run([excel, csv], []);
    expect(totals.counts.missing_in_2b).toBe(1);
    expect(totals.duplicates).toBe(1);
    expect(totals.atRiskPaise).toBe(1_134_00);
    const dup = rows.find((r) => r.billId === csv.id);
    expect(dup).toMatchObject({ rule: "duplicate", counted: false, bucket: "missing_in_2b" });
    expect(dup?.flags.map((f) => f.code)).toEqual(["duplicate"]);
    expect(dup?.reasonText).toMatch(/Duplicate bill – counted once/);
  });

  it("two identical bills inside one file both stay", () => {
    const { totals } = run([unnumbered("excel"), unnumbered("excel")], []);
    expect(totals.counts.missing_in_2b).toBe(2);
    expect(totals.duplicates).toBe(0);
  });

  it.each([
    ["date", { invoiceDate: "2026-11-28" }],
    ["taxable value", { taxableValue: 6_300_01 }],
    ["GST", { igst: 1_134_01 }],
    ["supplier", { supplierGstin: B }],
  ])("a different %s across files is not a duplicate", (_label, over) => {
    const { totals } = run([unnumbered("excel"), unnumbered("csv", over as Partial<BookBill>)], []);
    expect(totals.duplicates).toBe(0);
    expect(totals.counts.missing_in_2b).toBe(2);
  });

  it("matches copies one for one: 2 in the first file, 3 in the second -> one extra stays", () => {
    const { totals } = run([unnumbered("a"), unnumbered("a"), unnumbered("b"), unnumbered("b"), unnumbered("b")], []);
    expect(totals.duplicates).toBe(2);
    expect(totals.counts.missing_in_2b).toBe(3);
  });

  it("needs a GSTIN and a date to call it a repeat", () => {
    const { totals } = run([unnumbered("a", { supplierGstin: null }), unnumbered("b", { supplierGstin: null }), unnumbered("a", { invoiceDate: null }), unnumbered("b", { invoiceDate: null })], []);
    expect(totals.duplicates).toBe(0);
  });
});
