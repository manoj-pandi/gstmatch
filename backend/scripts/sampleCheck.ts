// Runs the matching engine on the files in ../samples and checks every case
// listed in samples/README.md. The expected values below were written from the
// README, not from the engine's output.
//   npm run sample-check
// The test suite runs the same check (tests/sampleCheck.test.ts).

import { readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { runEngine } from "../src/modules/matching/engine/match.js";
import type { BookBill, EngineResult, FlagCode, MatchRow, PortalInvoice, Rule } from "../src/modules/matching/engine/types.js";
import { parseGstr2bExcel, parseGstr2bJson, type Gstr2bDoc } from "../src/modules/uploads/parsers/gstr2b.js";
import { buildBills, stageRegister, suggestMapping, type BillInput } from "../src/modules/uploads/parsers/purchaseRegister.js";
import { readUploadedFile } from "../src/modules/uploads/parsers/readFile.js";

const SAMPLES = fileURLToPath(new URL("../../samples/", import.meta.url));
export const SAMPLE_CLIENT = { name: "Acme Traders", gstin: "27AAPFU0939F1ZV" };
export const SAMPLE_MONTH = "2026-11";

export const toPortalInvoices = (docs: Gstr2bDoc[]): PortalInvoice[] =>
  docs.map((doc, i) => ({
    id: `inv-${i + 1}`,
    section: doc.section,
    supplierGstin: doc.supplierGstin,
    supplierName: doc.supplierName,
    documentNo: doc.documentNo,
    documentDate: doc.documentDate,
    originalDocumentNo: doc.originalDocumentNo,
    reverseCharge: doc.reverseCharge,
    itcAvailable: doc.itcAvailable,
    itcReason: doc.itcReason,
    taxableValue: doc.taxableValue,
    igst: doc.igst,
    cgst: doc.cgst,
    sgst: doc.sgst,
    cess: doc.cess,
    invoiceValue: doc.invoiceValue,
  }));

export const toBookBills = (bills: BillInput[], startOrder = 0, prefix = "bill"): BookBill[] =>
  bills.map((bill, i) => ({
    id: `${prefix}-${bill.sourceRow}`,
    order: startOrder + i,
    sourceFile: prefix,
    sourceRow: bill.sourceRow,
    supplierGstin: bill.supplierGstin,
    supplierName: bill.supplierName,
    invoiceNo: bill.invoiceNo,
    invoiceDate: bill.invoiceDate,
    taxableValue: bill.taxableValue,
    igst: bill.igst,
    cgst: bill.cgst,
    sgst: bill.sgst,
    cess: bill.cess,
    total: bill.total,
  }));

export const loadSample2b = async (name: "gstr2b-nov-2026.json" | "gstr2b-nov-2026.xlsx") => {
  const read = await readUploadedFile(readFileSync(`${SAMPLES}${name}`), { json: true, xlsx: true }, "not a 2B");
  const file = read.kind === "json" ? parseGstr2bJson(read.text) : read.kind === "xlsx" ? parseGstr2bExcel(read.sheets) : null;
  if (!file) throw new Error(`couldn't read ${name}`);
  return toPortalInvoices(file.docs);
};

export const loadSampleRegister = async (name: "purchase-register-nov-2026.xlsx" | "purchase-register-nov-2026.csv") => {
  const read = await readUploadedFile(readFileSync(`${SAMPLES}${name}`), { xlsx: true, csv: true }, "not a register");
  const staged = stageRegister(read);
  const { mapping } = suggestMapping(staged.headers, undefined);
  return buildBills(staged.rows, mapping, SAMPLE_MONTH).bills;
};

// ---------- the cases from samples/README.md ----------

type Expect = { bucket: MatchRow["bucket"] | "not used yet"; rule?: Rule; flag?: FlagCode };
export type SampleCase = { name: string; find: { invoiceNo?: string; noInvoiceNo?: boolean }; expect: Expect; note?: string };

export const SAMPLE_CASES: SampleCase[] = [
  { name: "Exact match", find: { invoiceNo: "ZPH/26-27/0311" }, expect: { bucket: "matched", rule: "exact" } },
  { name: "Exact match", find: { invoiceNo: "BWC-7781" }, expect: { bucket: "matched", rule: "exact" } },
  { name: "Exact match", find: { invoiceNo: "OE/4410" }, expect: { bucket: "matched", rule: "exact" } },
  { name: "Same invoice, written differently (/ vs -)", find: { invoiceNo: "INV-2026-0412" }, expect: { bucket: "matched", rule: "exact", flag: "number_written_differently" } },
  { name: "Same invoice, written differently (0098 vs 98)", find: { invoiceNo: "98" }, expect: { bucket: "matched", rule: "leading_zeros" } },
  { name: "₹0.40 rounding gap", find: { invoiceNo: "NT/1189" }, expect: { bucket: "matched", rule: "exact", flag: "rounding" } },
  { name: "Wrong tax amount", find: { invoiceNo: "THS-2026-131" }, expect: { bucket: "mismatch", rule: "tax_mismatch" } },
  { name: "Missing in 2B (not filed)", find: { invoiceNo: "LL/2026/771" }, expect: { bucket: "missing_in_2b", rule: "not_in_2b" } },
  { name: "Missing in 2B (not filed)", find: { invoiceNo: "LL/2026/802" }, expect: { bucket: "missing_in_2b", rule: "not_in_2b" } },
  { name: "Only in 2B (not in the books)", find: { invoiceNo: "KPF-3321" }, expect: { bucket: "only_in_2b", rule: "not_in_books" } },
  {
    name: "Credit note CN-0007",
    find: { invoiceNo: "CN-0007" },
    expect: { bucket: "not used yet" },
    note: "README lists it as Only in 2B; the Module 4 brief says credit notes aren't matched yet, so it's counted as not used",
  },
  { name: "October bill filed in November", find: { invoiceNo: "PP-0998" }, expect: { bucket: "matched", rule: "exact", flag: "earlier_month" } },
  {
    name: "Amended invoice (b2ba) GG/1102A",
    find: { invoiceNo: "GG/1102A" },
    expect: { bucket: "missing_in_2b", flag: "amendment_in_2b" },
    note: "amendments aren't matched yet (Module 4 brief): the bill is flagged to check by hand",
  },
  { name: "ITC not available (reason P)", find: { invoiceNo: "SA/889" }, expect: { bucket: "matched", rule: "exact", flag: "itc_not_available" } },
  { name: "Bad GSTIN in the books", find: { invoiceNo: "TOS-404" }, expect: { bucket: "missing_in_2b", flag: "invalid_gstin" } },
  { name: "No invoice number in the books", find: { noInvoiceNo: true }, expect: { bucket: "missing_in_2b", flag: "no_invoice_number" } },
];

export type CaseResult = { name: string; invoice: string; expected: string; got: string; ok: boolean; reason: string; note?: string };

const describe = (e: Expect) => [e.bucket, e.rule, e.flag && `+${e.flag}`].filter(Boolean).join(" · ");

export const checkCases = (result: EngineResult, invoices: PortalInvoice[]): CaseResult[] =>
  SAMPLE_CASES.map((c) => {
    const label = c.find.invoiceNo ?? "(no number)";
    if (c.expect.bucket === "not used yet") {
      const invoice = invoices.find((inv) => inv.documentNo === c.find.invoiceNo);
      const inResults = result.rows.some((row) => row.invoiceNo === c.find.invoiceNo);
      const ok = Boolean(invoice) && invoice?.section !== "b2b" && !inResults && result.totals.notUsed[invoice?.section as "cdnr" | "b2ba"] > 0;
      return { name: c.name, invoice: label, expected: describe(c.expect), got: ok ? "not used yet" : inResults ? "in results" : "not found", ok, reason: "Counted under “not used yet”.", note: c.note };
    }
    const row = result.rows.find((r) => (c.find.noInvoiceNo ? r.billId !== null && !r.invoiceNo : r.invoiceNo === c.find.invoiceNo && r.counted));
    if (!row) return { name: c.name, invoice: label, expected: describe(c.expect), got: "not found", ok: false, reason: "", note: c.note };
    const hasFlag = !c.expect.flag || row.flags.some((flag) => flag.code === c.expect.flag);
    const ok = row.bucket === c.expect.bucket && (!c.expect.rule || row.rule === c.expect.rule) && hasFlag;
    const got = [row.bucket, row.rule, c.expect.flag && (hasFlag ? `+${c.expect.flag}` : `(no ${c.expect.flag})`)].filter(Boolean).join(" · ");
    return { name: c.name, invoice: label, expected: describe(c.expect), got, ok, reason: row.reasonText, note: c.note };
  });

export const runSampleCheck = async (twoB: "gstr2b-nov-2026.json" | "gstr2b-nov-2026.xlsx" = "gstr2b-nov-2026.json", register: "purchase-register-nov-2026.xlsx" | "purchase-register-nov-2026.csv" = "purchase-register-nov-2026.xlsx") => {
  const invoices = await loadSample2b(twoB);
  const bills = toBookBills(await loadSampleRegister(register));
  const result = runEngine({ month: SAMPLE_MONTH, client: SAMPLE_CLIENT, bills, invoices });
  return { result, cases: checkCases(result, invoices) };
};

export const formatTable = (cases: CaseResult[]) => {
  const lines = ["| # | Case | Invoice | Expected | Got | |", "|---|---|---|---|---|---|"];
  cases.forEach((c, i) => lines.push(`| ${i + 1} | ${c.name} | ${c.invoice} | ${c.expected} | ${c.got} | ${c.ok ? "✅" : "❌"} |`));
  return lines.join("\n");
};

// run directly: print the table
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { result, cases } = await runSampleCheck();
  console.log(formatTable(cases));
  console.log(`\n${cases.filter((c) => c.ok).length} of ${cases.length} cases as expected`);
  console.log("totals:", JSON.stringify(result.totals));
  for (const c of cases) console.log(`- ${c.invoice}: ${c.reason}${c.note ? `  [note: ${c.note}]` : ""}`);

  // the same register uploaded twice (Excel and CSV) must give the same totals
  const invoices = await loadSample2b("gstr2b-nov-2026.json");
  const excel = toBookBills(await loadSampleRegister("purchase-register-nov-2026.xlsx"), 0, "excel");
  const csv = toBookBills(await loadSampleRegister("purchase-register-nov-2026.csv"), 1_000_000, "csv");
  const twice = runEngine({ month: SAMPLE_MONTH, client: SAMPLE_CLIENT, bills: [...excel, ...csv], invoices }).totals;
  const same = JSON.stringify(twice.counts) === JSON.stringify(result.totals.counts) && twice.safeToClaimPaise === result.totals.safeToClaimPaise && twice.atRiskPaise === result.totals.atRiskPaise;
  console.log(`\nExcel + CSV together: ${JSON.stringify(twice.counts)}, ${twice.duplicates} duplicates counted once -> ${same ? "same totals as Excel alone ✅" : "DIFFERENT totals ❌"}`);
}
