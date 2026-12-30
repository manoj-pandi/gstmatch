// The matching engine's inputs and outputs. Plain data only: no database, no
// Prisma types, so the engine is easy to test and to explain.
// Money is always whole paise (integers). Dates are "YYYY-MM-DD" strings.

export type Bucket = "matched" | "mismatch" | "missing_in_2b" | "only_in_2b";

// Which rule put a row in its bucket (shown in the report as "why").
export type Rule =
  | "exact" // same GSTIN + same invoice number + tax within ₹1
  | "tax_mismatch" // same GSTIN + same invoice number, tax differs by more than ₹1
  | "leading_zeros" // same GSTIN, numbers equal once leading zeros are ignored (001 vs 1)
  | "same_pan" // same business (PAN), but filed from a different GSTIN
  | "not_in_2b" // in the books, not in GSTR-2B
  | "not_in_books" // in GSTR-2B, not in the books
  | "duplicate"; // the same bill twice in the books: counted once

export type Confidence = "high" | "medium";

export type FlagCode =
  | "earlier_month" // the bill is from an earlier month but filed in this GSTR-2B
  | "itc_not_available" // GSTR-2B says ITC isn't available (itcavl = N)
  | "reverse_charge"
  | "date_differs" // dates more than a few days apart on a match
  | "number_written_differently" // matched, but the invoice numbers aren't written the same way
  | "rounding" // tax differs by a few paise, within ₹1
  | "duplicate" // a repeat of another bill in the books
  | "amendment_in_2b" // an amended invoice (B2BA) with this number is in GSTR-2B
  | "no_invoice_number"
  | "invalid_gstin";

export type Flag = { code: FlagCode; text: string };

// One row of the purchase register.
export type BookBill = {
  id: string;
  // order in the books (file upload order, then row): decides "first" for duplicates
  order: number;
  // which uploaded file the row came from: repeats of a bill with no invoice
  // number count as duplicates only across files, never within one file
  sourceFile: string;
  sourceRow: number;
  supplierGstin: string | null;
  supplierName: string | null;
  invoiceNo: string | null;
  invoiceDate: string | null;
  taxableValue: number | null;
  igst: number;
  cgst: number;
  sgst: number;
  cess: number;
  total: number | null;
};

// One document from GSTR-2B.
export type PortalInvoice = {
  id: string;
  section: "b2b" | "b2ba" | "cdnr";
  supplierGstin: string;
  supplierName: string | null;
  documentNo: string;
  documentDate: string;
  // amended invoices (b2ba): the number they replace
  originalDocumentNo: string | null;
  reverseCharge: boolean;
  itcAvailable: boolean;
  itcReason: string | null;
  taxableValue: number;
  igst: number;
  cgst: number;
  sgst: number;
  cess: number;
  invoiceValue: number | null;
};

export type EngineInput = {
  month: string; // "2026-11"
  client: { name: string; gstin: string };
  bills: BookBill[];
  invoices: PortalInvoice[];
};

export type MatchRow = {
  bucket: Bucket;
  rule: Rule;
  confidence: Confidence;
  billId: string | null;
  invoiceId: string | null;
  // for listing and search without joining back to the source rows
  supplierGstin: string | null;
  supplierName: string | null;
  invoiceNo: string | null;
  invoiceDate: string | null;
  bookTax: number | null;
  portalTax: number | null;
  amountAtRisk: number;
  // false for duplicates: shown, but left out of counts and totals
  counted: boolean;
  flags: Flag[];
  reasonText: string;
  supplierMessage: string | null;
};

export type Totals = {
  counts: Record<Bucket, number>;
  duplicates: number;
  billsCompared: number;
  // set after the engine: bills that came from AI reading (Module 6); missing in older runs
  aiBills?: number;
  invoicesCompared: number;
  safeToClaimPaise: number; // ITC from matched rows that GSTR-2B says is available
  atRiskPaise: number; // mismatch gaps + bills missing in GSTR-2B
  itcNotAvailablePaise: number; // matched, but GSTR-2B says ITC isn't available
  suppliersToContact: number;
  notUsed: { b2ba: number; cdnr: number }; // amendments and notes aren't matched yet
};

export type EngineResult = { rows: MatchRow[]; totals: Totals };
