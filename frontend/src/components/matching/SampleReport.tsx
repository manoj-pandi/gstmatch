"use client";

import { useState } from "react";
import type { Bucket, MatchResult, MatchTotals } from "@/lib/matching";
import { previewHref, type Preview } from "@/lib/preview";
import { routes, SAMPLE_ID } from "@/lib/routes";
import { SAMPLE } from "@/lib/sample-data";
import { ReportSummary } from "./ReportSummary";

// The first-version report in sample mode: the made-up month, no API calls.
// Numbers agree with lib/sample-data.ts (19 matched, 2 mismatch, 3 missing, 1 only in 2B).

const TOTALS: MatchTotals = {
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

const message = (supplier: string, details: string, ask: string) =>
  `Dear ${supplier},\n\nThis is ${SAMPLE.clientName} (GSTIN ${SAMPLE.gstin}). ${details}\n\n${ask}\n\nThank you,\n${SAMPLE.clientName}`;

const row = (id: string, bucket: Bucket, over: Partial<MatchResult>): MatchResult => ({
  id,
  bucket,
  rule: "exact",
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
  reasonText: "",
  supplierMessage: null,
  ...over,
});

const ROWS: MatchResult[] = [
  row("s1", "mismatch", {
    rule: "tax_mismatch",
    supplierName: "KL Cement Agencies",
    supplierGstin: "33AAKCK2211L1Z8",
    invoiceNo: "KLC/2026/448",
    invoiceDate: "2026-11-12",
    bookTax: 9000,
    portalTax: 900,
    amountAtRisk: 8100,
    reasonText: "GST is ₹9,000 in your books but ₹900 in GSTR-2B. You can claim ₹900; ₹8,100 is at risk until the supplier corrects it.",
    supplierMessage: message("KL Cement Agencies", "Your invoice KLC/2026/448 dated 12/11/2026 shows GST of ₹900 in GSTR-2B, but your bill says ₹9,000.", "Please check and amend it in your GSTR-1."),
  }),
  row("s2", "missing_in_2b", {
    rule: "not_in_2b",
    supplierName: "XYZ Tools",
    supplierGstin: "33AAFFX4410M1Z2",
    invoiceNo: "XT-1187",
    invoiceDate: "2026-11-19",
    bookTax: 7200,
    amountAtRisk: 7200,
    reasonText: "This bill isn’t in GSTR-2B for November 2026. The supplier may not have filed it yet.",
    supplierMessage: message("XYZ Tools", "Your invoice XT-1187 dated 19/11/2026 for GST of ₹7,200 isn’t in our GSTR-2B.", "Please file it in your GSTR-1 so we can claim the credit."),
  }),
  row("s3", "matched", {
    rule: "exact",
    supplierName: "ABC Paints",
    supplierGstin: "33AABCA1111B1Z2",
    invoiceNo: "INV/2026/001",
    invoiceDate: "2026-11-03",
    bookTax: 14_400,
    portalTax: 14_400,
    reasonText: "Same supplier, invoice number and GST in your books and in GSTR-2B.",
    flags: [{ code: "number_written_differently", text: "Written as INV/2026/001 in your books and INV-2026-001 in GSTR-2B." }],
  }),
  row("s4", "only_in_2b", {
    rule: "not_in_books",
    supplierName: "Raja Tiles",
    supplierGstin: "33AAGFR7788Q1Z9",
    invoiceNo: "RT-0921",
    invoiceDate: "2026-11-25",
    portalTax: 3_240,
    reasonText: "This invoice is in GSTR-2B but not in your books. Add the bill if you received it.",
  }),
  row("s5", "matched", {
    supplierName: "Sakthi Electricals",
    supplierGstin: "33AAPCS5520D1Z6",
    invoiceNo: "SE/556",
    invoiceDate: "2026-11-08",
    bookTax: 5_400,
    portalTax: 5_399.6,
    reasonText: "Same supplier, invoice number and GST in your books and in GSTR-2B.",
    flags: [{ code: "rounding", text: "GST differs by ₹0.40, within the ₹1 allowed for rounding." }],
  }),
];

export const SampleReport = ({ preview }: { preview: Preview }) => {
  const [bucket, setBucket] = useState<Bucket | null>(null);
  return (
    <ReportSummary
      clientName={SAMPLE.clientName}
      clientHref={previewHref(routes.dashboard, preview)}
      monthLabel={SAMPLE.month}
      isSample
      totals={TOTALS}
      filesHref={previewHref(routes.period(SAMPLE_ID), preview)}
      bucket={bucket}
      onBucket={setBucket}
      results={bucket ? ROWS.filter((result) => result.bucket === bucket) : ROWS}
      footer={<p className="border-t border-line px-5 py-3.5 text-[13px] text-subtle">A few rows from the sample month. Your own report lists every bill.</p>}
    />
  );
};
