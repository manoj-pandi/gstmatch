import { describe, expect, it } from "vitest";
import { formatTable, loadSample2b, loadSampleRegister, runSampleCheck, SAMPLE_CASES, SAMPLE_CLIENT, SAMPLE_MONTH, toBookBills } from "../scripts/sampleCheck.js";
import { runEngine } from "../src/modules/matching/engine/match.js";
import type { BookBill, PortalInvoice } from "../src/modules/matching/engine/types.js";

// Runs the real parsers + engine on samples/ and checks every case listed in
// samples/README.md. Expectations live in scripts/sampleCheck.ts, written from
// the README, not from the engine's output.
describe("sample check", () => {
  const combos = [
    ["gstr2b-nov-2026.json", "purchase-register-nov-2026.xlsx"],
    ["gstr2b-nov-2026.xlsx", "purchase-register-nov-2026.csv"],
  ] as const;

  it.each(combos)("%s + %s: every README case lands where expected", async (twoB, register) => {
    const { result, cases } = await runSampleCheck(twoB, register);
    console.log(`\n${twoB} + ${register}\n${formatTable(cases)}\n${cases.filter((c) => c.ok).length} of ${cases.length} as expected`);
    expect(cases).toHaveLength(SAMPLE_CASES.length);
    expect(cases.filter((c) => !c.ok)).toEqual([]);
    expect(result.totals.counts).toEqual({ matched: 18, mismatch: 1, missing_in_2b: 5, only_in_2b: 1 });
    expect(result.totals.notUsed).toEqual({ b2ba: 1, cdnr: 1 });
  });
});

describe("the same register uploaded twice", () => {
  it("Excel + CSV gives exactly the Excel-only totals", async () => {
    const invoices = await loadSample2b("gstr2b-nov-2026.json");
    const excel = toBookBills(await loadSampleRegister("purchase-register-nov-2026.xlsx"), 0, "excel");
    const csv = toBookBills(await loadSampleRegister("purchase-register-nov-2026.csv"), 1_000_000, "csv");
    const input = { month: SAMPLE_MONTH, client: SAMPLE_CLIENT, invoices };
    const once = runEngine({ ...input, bills: excel }).totals;
    const twice = runEngine({ ...input, bills: [...excel, ...csv] }).totals;
    console.log(`\nExcel only: ${JSON.stringify(once.counts)} safe ${once.safeToClaimPaise} risk ${once.atRiskPaise}\nExcel + CSV: ${JSON.stringify(twice.counts)} safe ${twice.safeToClaimPaise} risk ${twice.atRiskPaise} duplicates ${twice.duplicates}`);
    expect(twice.counts).toEqual({ matched: 18, mismatch: 1, missing_in_2b: 5, only_in_2b: 1 });
    expect(twice.safeToClaimPaise).toBe(196_155_00);
    expect(twice.atRiskPaise).toBe(9_864_00);
    expect(twice).toMatchObject({ ...once, duplicates: 24, billsCompared: 48 });
  });
});

describe("performance", () => {
  it("20,000 bills × 20,000 invoices finishes in a few seconds", () => {
    const gstins = ["27AAPFU0939F1ZV", "29AAGCB7383J1Z4", "29AAPFU0939F1ZR"];
    const bills: BookBill[] = [];
    const invoices: PortalInvoice[] = [];
    for (let n = 0; n < 20_000; n++) {
      const gstin = gstins[n % 3];
      const tax = 1_000_00 + (n % 997);
      bills.push({ id: `b${n}`, order: n, sourceFile: "f1", sourceRow: n + 2, supplierGstin: gstin, supplierName: "S", invoiceNo: `INV/${n}`, invoiceDate: "2026-11-10", taxableValue: tax * 5, igst: tax, cgst: 0, sgst: 0, cess: 0, total: tax * 6 });
      // mix: most exact, some tax gaps, some leading zeros, some unrelated
      const kind = n % 10;
      const documentNo = kind === 7 ? `INV-0${n}` : kind === 8 ? `OTHER-${n}` : `INV-${n}`;
      invoices.push({ id: `i${n}`, section: "b2b", supplierGstin: gstin, supplierName: "S", documentNo, documentDate: "2026-11-10", originalDocumentNo: null, reverseCharge: false, itcAvailable: true, itcReason: null, taxableValue: tax * 5, igst: kind === 9 ? tax + 500 : tax, cgst: 0, sgst: 0, cess: 0, invoiceValue: tax * 6 });
    }
    const started = performance.now();
    const { rows, totals } = runEngine({ month: "2026-11", client: { name: "Perf", gstin: "27AABCU9603R1ZN" }, bills, invoices });
    const ms = performance.now() - started;
    console.log(`\nperformance: 20,000 × 20,000 in ${Math.round(ms)} ms`);
    expect(ms).toBeLessThan(5000);
    expect(totals.counts).toEqual({ matched: 16_000, mismatch: 2_000, missing_in_2b: 2_000, only_in_2b: 2_000 });
    expect(rows).toHaveLength(22_000);
  }, 30_000);
});
