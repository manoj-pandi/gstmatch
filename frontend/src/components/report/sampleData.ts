import type { Bucket, MatchTotals } from "@/lib/matching";
import type { ClientView, ReportNumbers, ReportQuery, ReportResult, ResultTab, SupplierGroup } from "@/lib/reports";
import { SAMPLE } from "@/lib/sample-data";

// The made-up sample month for the Report, Reports and shared pages (no API).
// Numbers agree with lib/sample-data.ts: 24 bills, 19 matched, 2 mismatch,
// 3 missing, 1 only in 2B; ₹1,84,600 safe to claim and ₹24,800 at risk.

const ME = `${SAMPLE.clientName}\nGSTIN ${SAMPLE.gstin}`;

const row = (id: string, bucket: Bucket, over: Partial<ReportResult>): ReportResult => ({
  id,
  bucket,
  rule: bucket === "matched" ? "exact" : bucket === "missing_in_2b" ? "not_in_2b" : bucket === "only_in_2b" ? "not_in_books" : "tax_mismatch",
  confidence: "high",
  supplierGstin: null,
  supplierName: null,
  invoiceNo: null,
  invoiceDate: null,
  bookTax: null,
  portalTax: null,
  amountAtRisk: 0,
  counted: true,
  flags: [],
  reasonText: "Matched. Same supplier, invoice number and GST.",
  supplierMessage: null,
  resolvedIn: null,
  portalDate: null,
  ...over,
});

const message = (supplier: string, items: string[]) =>
  [`Hello ${supplier},`, "", `This is ${SAMPLE.clientName} (GSTIN ${SAMPLE.gstin}). While checking our GSTR-2B for ${SAMPLE.month}, we found ${items.length === 1 ? "one of your invoices that needs" : `${items.length} of your invoices that need`} a look:`, "", ...items, "", "Thank you,", ME].join("\n");

const DETAILED: ReportResult[] = [
  row("s5", "mismatch", {
    supplierName: "KL Cement Agencies",
    supplierGstin: "33AAECK4521D1Z7",
    invoiceNo: "KLC/118/26",
    invoiceDate: "2026-11-08",
    bookTax: 9000,
    portalTax: 900,
    amountAtRisk: 8100,
    reasonText: "GST doesn’t match: ₹9,000 in your books, ₹900 in GSTR-2B (₹8,100 more in your books). You can claim only ₹900, so ₹8,100 is at risk.",
    supplierMessage: message("KL Cement Agencies", [
      "Invoice KLC/118/26 dated 08/11/2026: our books show GST of ₹9,000, but our GSTR-2B shows ₹900. Please check the GST and correct it in your next GSTR-1, or send us a corrected invoice.",
    ]),
  }),
  row("s6", "mismatch", {
    rule: "same_pan",
    confidence: "medium",
    supplierName: "Sri Balaji Paints",
    supplierGstin: "33AAJFB9900J1Z2",
    invoiceNo: "SBP/26/71",
    invoiceDate: "2026-11-14",
    bookTax: 7560,
    portalTax: 7560,
    amountAtRisk: 7560,
    reasonText: "Filed from a different GSTIN of the same business: 32AAJFB9900J1Z4 in GSTR-2B, 33AAJFB9900J1Z2 in your books.",
    supplierMessage: message("Sri Balaji Paints", [
      "Invoice SBP/26/71 dated 14/11/2026: it appears in our GSTR-2B under your GSTIN 32AAJFB9900J1Z4, but the invoice we have shows GSTIN 33AAJFB9900J1Z2. Please confirm which GSTIN is correct, and correct either the invoice or your GSTR-1.",
    ]),
  }),
  row("s7", "missing_in_2b", {
    supplierName: "XYZ Tools",
    supplierGstin: "33AAMFX6060K1Z5",
    invoiceNo: "XT/509",
    invoiceDate: "2026-11-19",
    bookTax: 5000,
    amountAtRisk: 5000,
    reasonText: "Not in GSTR-2B for November 2026. The supplier may not have filed it yet, or filed it with different details.",
    supplierMessage: message("XYZ Tools", ["Invoice XT/509 dated 19/11/2026 (GST ₹5,000): it isn’t showing in our GSTR-2B. Please check that it’s included in your GSTR-1 with our GSTIN 33AAPFS1234K1Z5."]),
  }),
  row("s8", "missing_in_2b", {
    supplierName: "Arun Hardware",
    supplierGstin: "33AANFA2323L1Z8",
    invoiceNo: "AH/77",
    invoiceDate: "2026-11-21",
    bookTax: 2340,
    amountAtRisk: 2340,
    reasonText: "Not in GSTR-2B for November 2026. The supplier may not have filed it yet, or filed it with different details.",
    supplierMessage: message("Arun Hardware", ["Invoice AH/77 dated 21/11/2026 (GST ₹2,340): it isn’t showing in our GSTR-2B. Please check that it’s included in your GSTR-1 with our GSTIN 33AAPFS1234K1Z5."]),
  }),
  row("s9", "missing_in_2b", {
    supplierName: "Lakshmi Steels",
    supplierGstin: "33AAQFL8181N1Z3",
    invoiceNo: "LS/2026/312",
    invoiceDate: "2026-11-26",
    bookTax: 1800,
    amountAtRisk: 1800,
    reasonText: "Not in GSTR-2B for November 2026. The supplier may not have filed it yet, or filed it with different details.",
    supplierMessage: message("Lakshmi Steels", ["Invoice LS/2026/312 dated 26/11/2026 (GST ₹1,800): it isn’t showing in our GSTR-2B. Please check that it’s included in your GSTR-1 with our GSTIN 33AAPFS1234K1Z5."]),
  }),
  row("s10", "only_in_2b", {
    supplierName: "Sri Durga Traders",
    supplierGstin: "33AAPFD4545M1Z0",
    invoiceNo: "SDT/1180",
    invoiceDate: "2026-11-27",
    portalTax: 1260,
    reasonText: "In GSTR-2B, but not in your books. Check whether you received this bill and add it to your purchase register.",
  }),
  row("s1", "matched", {
    supplierName: "ABC Paints",
    supplierGstin: "33AABCA1111B1Z2",
    invoiceNo: "INV/2026/001",
    invoiceDate: "2026-11-03",
    bookTax: 18000,
    portalTax: 18000,
    reasonText: "Matched. Same supplier, invoice number and GST (₹18,000).",
    flags: [{ code: "number_written_differently", text: "Written as “INV/2026/001” in your books and “INV-2026-001” in GSTR-2B." }],
  }),
  row("s2", "matched", { supplierName: "Sakthi Pipes", supplierGstin: "33AAFCS7788E1Z1", invoiceNo: "SP-2026-044", invoiceDate: "2026-11-04", bookTax: 3960, portalTax: 3960 }),
  row("s3", "matched", {
    supplierName: "Velan Electricals",
    supplierGstin: "33AAGFV3344G1Z0",
    invoiceNo: "VE1203",
    invoiceDate: "2026-11-06",
    bookTax: 3330.4,
    portalTax: 3330,
    flags: [{ code: "rounding", text: "GST differs by ₹0.40, within the ₹1 allowed for rounding." }],
  }),
  row("s4", "matched", {
    supplierName: "Raja Tiles",
    supplierGstin: "33AAKFR1290F1Z4",
    invoiceNo: "RT/882",
    invoiceDate: "2026-10-29",
    bookTax: 6480,
    portalTax: 6480,
    flags: [{ code: "earlier_month", text: "October bill filed in November 2026: claim it this month." }],
  }),
];

// the other 15 matched bills, plain exact matches
const MORE: [string, string, string, number][] = [
  ["Kumaran Timbers", "33AAGFK2121H1Z6", "KT/4410", 12600],
  ["Meenakshi Glass", "33AAHFM5151J1Z9", "MG-0921", 8460],
  ["Selvam Bolts & Nuts", "33AAIFS3434K1Z2", "SBN/2211", 2340],
  ["Annai Plywood", "33AAJFA6767L1Z5", "AP/26/118", 15300],
  ["Ganesh Sanitaryware", "33AAKFG9898M1Z8", "GS-7781", 9900],
  ["Royal Locks", "33AALFR1212N1Z1", "RL/0456", 4050],
  ["Prakash Paints", "33AAMFP4545P1Z4", "PP/26/332", 11700],
  ["Vijay Cables", "33AANFV7878Q1Z7", "VC-1180", 6840],
  ["Thangam Tools", "33AAOFT1010R1Z0", "TT/509", 3150],
  ["Bharathi Fasteners", "33AAPFB2323S1Z3", "BF-2290", 1980],
  ["Kaveri Cement", "33AAQFK5656T1Z6", "KC/1102", 27000],
  ["Senthil Pipes", "33AARFS8989U1Z9", "SP/7712", 5220],
  ["Nila Electricals", "33AASFN1313V1Z2", "NE-4431", 7380],
  ["Jothi Hardware Mart", "33AATFJ4646W1Z5", "JHM/118", 2880],
  ["Murali Steel Centre", "33AAUFM7979X1Z8", "MSC/2026/71", 19260],
];

export const SAMPLE_RESULTS: ReportResult[] = [
  ...DETAILED,
  ...MORE.map(([name, gstin, no, tax], index) =>
    row(`m${index}`, "matched", {
      supplierName: name,
      supplierGstin: gstin,
      invoiceNo: no,
      invoiceDate: `2026-11-${String(7 + index).padStart(2, "0")}`,
      bookTax: tax,
      portalTax: tax,
      reasonText: `Matched. Same supplier, invoice number and GST (₹${tax.toLocaleString("en-IN")}).`,
    }),
  ),
];

export const SAMPLE_TOTALS: MatchTotals = {
  counts: { matched: SAMPLE.matched, mismatch: 2, missing_in_2b: 3, only_in_2b: 1 },
  duplicates: 0,
  billsCompared: SAMPLE.billsChecked,
  invoicesCompared: 22,
  safeToClaim: SAMPLE.safeToClaim,
  atRisk: SAMPLE.atRisk,
  itcNotAvailable: 0,
  suppliersToContact: SAMPLE.suppliersToContact,
  notUsed: { b2ba: 0, cdnr: 0 },
};

export const SAMPLE_NUMBERS: ReportNumbers = {
  billsInBooks: SAMPLE.billsChecked,
  aiBills: 6,
  excelBills: SAMPLE.billsChecked - 6,
  atRiskNow: SAMPLE.atRisk,
  resolvedAmount: 0,
  resolvedCount: 0,
  suppliersToMessage: SAMPLE.suppliersToContact,
};

export const SAMPLE_PAGE_SIZE = 25;

const FLAG_CODES: Record<string, string[]> = {
  rounding: ["rounding"],
  earlier: ["earlier_month"],
  itc: ["itc_not_available"],
  check: ["date_differs", "amendment_in_2b", "no_invoice_number", "invalid_gstin"],
};

// the same tabs, search, filters and sorts as the API, on the sample rows
export const sampleQuery = (query: ReportQuery) => {
  const search = query.q.trim().toLowerCase();
  const filtered = SAMPLE_RESULTS.filter((result) => {
    if (search && ![result.supplierName, result.supplierGstin, result.invoiceNo].some((value) => value?.toLowerCase().includes(search))) return false;
    return query.flags.every((flag) =>
      flag === "check" && result.confidence === "medium" ? true : result.flags.some((item) => FLAG_CODES[flag].includes(item.code)),
    );
  });
  const inTab = (tab: ResultTab) => filtered.filter((result) => (tab === "all" ? result.counted : tab === "duplicates" ? !result.counted : result.counted && result.bucket === tab));
  const tabCounts = Object.fromEntries((["all", "matched", "mismatch", "missing_in_2b", "only_in_2b", "duplicates"] as ResultTab[]).map((tab) => [tab, inTab(tab).length])) as Record<ResultTab, number>;
  const order = SAMPLE_RESULTS.map((result) => result.id);
  const sorted = [...inTab(query.tab)].sort((a, b) => {
    const byOrder = order.indexOf(a.id) - order.indexOf(b.id);
    if (query.sort === "risk") return b.amountAtRisk - a.amountAtRisk || byOrder;
    if (query.sort === "date") return (b.invoiceDate ?? "").localeCompare(a.invoiceDate ?? "") || byOrder;
    if (query.sort === "supplier") return (a.supplierName ?? "").localeCompare(b.supplierName ?? "") || byOrder;
    return byOrder;
  });
  const pages = Math.max(1, Math.ceil(sorted.length / SAMPLE_PAGE_SIZE));
  return {
    tabCounts,
    total: sorted.length,
    pages,
    results: sorted.slice((query.page - 1) * SAMPLE_PAGE_SIZE, query.page * SAMPLE_PAGE_SIZE),
  };
};

export const SAMPLE_SUPPLIERS: SupplierGroup[] = DETAILED.filter((result) => result.supplierMessage).map((result) => ({
  key: result.supplierGstin ?? result.id,
  supplierName: result.supplierName,
  supplierGstin: result.supplierGstin,
  amountAtRisk: result.amountAtRisk,
  subject: `GST invoices to check – ${SAMPLE.clientName} – ${SAMPLE.month}`,
  message: result.supplierMessage ?? "",
  issues: [
    {
      resultId: result.id,
      invoiceNo: result.invoiceNo,
      invoiceDate: result.invoiceDate,
      bucket: result.bucket,
      amountAtRisk: result.amountAtRisk,
      text: result.reasonText,
      plain:
        result.rule === "same_pan"
          ? `Bill ${result.invoiceNo}: they filed it from another of their GST numbers, not the one on your bill.`
          : result.bucket === "mismatch"
            ? `Bill ${result.invoiceNo}: your bill shows GST of ₹${(result.bookTax ?? 0).toLocaleString("en-IN")}, but they filed ₹${(result.portalTax ?? 0).toLocaleString("en-IN")}.`
            : `Bill ${result.invoiceNo} isn’t in your GSTR-2B yet. They may not have filed it.`,
    },
  ],
}));

export const SAMPLE_CLIENT_VIEW: ClientView = {
  client: { name: SAMPLE.clientName, gstin: SAMPLE.gstin },
  month: "2026-11",
  monthLabel: SAMPLE.month,
  sharedBy: "Kavitha Rao",
  expiresAt: "2027-01-10T10:00:00.000Z",
  matchedAt: "2026-12-12T10:30:00.000Z",
  numbers: { safeToClaim: SAMPLE.safeToClaim, atRisk: SAMPLE.atRisk, billsInBooks: SAMPLE.billsChecked, matched: SAMPLE.matched, needFix: 5, onlyIn2b: 1, resolved: 0 },
  suppliers: SAMPLE_SUPPLIERS.map((group) => ({
    name: group.supplierName ?? "",
    gstin: group.supplierGstin,
    amountAtRisk: group.amountAtRisk,
    kind: group.issues[0].bucket === "missing_in_2b" ? "missing" : "mismatch",
    lines: group.issues.map((issue) => issue.plain),
  })),
};
