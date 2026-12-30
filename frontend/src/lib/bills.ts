import { api } from "@/lib/api";

// AI-read bills and the Review page (Module 6), as the API sends them
// (backend/src/modules/bills/schema.ts). DEMO ONLY: Gemini's free tier.

export const BILL_FIELDS = [
  { key: "supplierName", label: "Supplier name", kind: "text" },
  { key: "supplierGstin", label: "Supplier GSTIN", kind: "gstin" },
  { key: "invoiceNo", label: "Invoice number", kind: "text" },
  { key: "invoiceDate", label: "Invoice date", kind: "date" },
  { key: "taxableValue", label: "Taxable value", kind: "money" },
  { key: "igst", label: "IGST", kind: "money" },
  { key: "cgst", label: "CGST", kind: "money" },
  { key: "sgst", label: "SGST", kind: "money" },
  { key: "cess", label: "Cess", kind: "money" },
  { key: "total", label: "Total", kind: "money" },
  { key: "placeOfSupply", label: "Place of supply", kind: "text" },
] as const;

export type BillField = (typeof BILL_FIELDS)[number]["key"];
export type Confidence = "high" | "medium" | "low";
// value: dates "2026-11-14", amounts "12345.67", or null
export type ReadField = { value: string | null; seen: string | null; confidence: Confidence; reason: string | null };
export type ReadFields = Record<BillField, ReadField>;
export type BillStatus = "reading" | "review" | "unreadable" | "saved";

export type ReviewBill = {
  id: string;
  name: string;
  status: BillStatus;
  autoChecked: boolean;
  confirmed: boolean;
  fields: ReadFields | null;
  error: string | null;
  hasFile: boolean;
  mimeType: string | null;
  pages: number;
  fileExpiresAt: string | null;
  uploadedAt: string;
};

export type ReviewView = {
  period: { id: string; month: string; monthLabel: string; status: string; client: { id: string; name: string; gstin: string } };
  bills: ReviewBill[];
  counts: { reading: number; review: number; unreadable: number; saved: number; autoChecked: number };
};

export const DEMO_NOTE = "AI reading uses Google Gemini’s free tier. Upload sample bills only, never real client bills.";
export const DEMO_BADGE = "Demo · sample bills only";

export const fetchReview = async (periodId: string) => (await api<{ review: ReviewView }>(`/api/periods/${encodeURIComponent(periodId)}/review`)).review;

export const billFileUrl = (billId: string) => `/api/bills/${encodeURIComponent(billId)}/file`;

// what the edit boxes show: dates as DD/MM/YYYY, amounts without trailing ".00" noise kept as typed
export const toInput = (key: BillField, value: string | null) => {
  if (value === null) return "";
  if (key === "invoiceDate" && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value.split("-").reverse().join("/");
  return value;
};

// the order a person checks fields in: Low first, then Medium, then the rest as on the bill
const RANK: Record<Confidence, number> = { low: 0, medium: 1, high: 2 };
export const fieldsInCheckOrder = (fields: ReadFields | null) =>
  BILL_FIELDS.map((field, index) => ({ ...field, index, read: fields?.[field.key] ?? null })).sort(
    (a, b) => RANK[a.read?.confidence ?? "low"] - RANK[b.read?.confidence ?? "low"] || a.index - b.index,
  );

// "₹22,302.00" for a canonical amount
export const showAmount = (value: string | null) => {
  const amount = value === null ? NaN : Number(value);
  return Number.isFinite(amount) ? `₹${amount.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : "—";
};
