import { z } from "zod";

// AI bill reading (Module 6): the fields we read from a bill, the shape we ask
// Gemini to answer in, and what the Review page gets back.

export const MAX_BILLS = 30; // AI-read bills per month
export const MAX_PDF_PAGES = 5;
// files go 23 h after upload; the hourly cleanup makes that "within 24 hours"
export const BILL_FILE_HOURS = 23;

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
export const BILL_FIELD_KEYS = BILL_FIELDS.map((field) => field.key) as BillField[];
export const FIELD_LABELS = Object.fromEntries(BILL_FIELDS.map((field) => [field.key, field.label])) as Record<BillField, string>;
export const MONEY_FIELDS: BillField[] = ["taxableValue", "igst", "cgst", "sgst", "cess", "total"];

// ---------- Gemini's answer ----------

// Everything the model says is untrusted: text is clipped, wrong types become
// null/false, and keys we didn't ask for are dropped (zod strips them).
const clippedText = (max: number) =>
  z
    .union([z.string(), z.number()])
    .nullish()
    .transform((value) => {
      if (value === null || value === undefined) return null;
      const text = String(value).replace(/\s+/g, " ").trim().slice(0, max);
      return text === "" ? null : text;
    })
    .catch(null);

const aiFieldSchema = z
  .object({
    value: clippedText(200),
    seen: clippedText(200),
    unclear: z.boolean().catch(false).default(false),
    why: clippedText(160),
  })
  .catch({ value: null, seen: null, unclear: false, why: null });

export const aiAnswerSchema = z.object({
  isBill: z.boolean(),
  fields: z.object(Object.fromEntries(BILL_FIELD_KEYS.map((key) => [key, aiFieldSchema.optional()])) as Record<BillField, z.ZodOptional<typeof aiFieldSchema>>),
});
export type AiAnswer = z.infer<typeof aiAnswerSchema>;
export type AiField = z.infer<typeof aiFieldSchema>;

// The same shape as JSON Schema, for Gemini's structured output.
const fieldJsonSchema = {
  type: "object",
  properties: {
    value: { type: ["string", "null"], description: "The value, cleaned up: amounts as plain numbers (12345.67), dates as DD/MM/YYYY. null if not on the bill." },
    seen: { type: ["string", "null"], description: "The exact characters printed on the bill for this value, unchanged." },
    unclear: { type: "boolean", description: "true if any character was hard to read, cut off, smudged, or could be another character (O/0, l/1, S/5, B/8)." },
    why: { type: ["string", "null"], description: "If unclear: a few plain words saying what was hard to read." },
  },
  required: ["value", "seen", "unclear", "why"],
};

export const AI_RESPONSE_SCHEMA = {
  type: "object",
  properties: {
    isBill: { type: "boolean", description: "true only if the document is a purchase bill or tax invoice." },
    fields: {
      type: "object",
      properties: Object.fromEntries(BILL_FIELD_KEYS.map((key) => [key, fieldJsonSchema])),
      required: BILL_FIELD_KEYS,
    },
  },
  required: ["isBill", "fields"],
};

// ---------- after our own checks ----------

export type Confidence = "high" | "medium" | "low";
// value: canonical text (dates yyyy-mm-dd, amounts "12345.67"), or null
export type ReadField = { value: string | null; seen: string | null; confidence: Confidence; reason: string | null };
export type ReadFields = Record<BillField, ReadField>;

// ---------- Review page ----------

export type BillStatus = "reading" | "review" | "unreadable" | "saved";

export type ReviewBill = {
  id: string;
  name: string;
  status: BillStatus;
  autoChecked: boolean;
  confirmed: boolean;
  fields: ReadFields | null;
  error: string | null;
  // the bill can still be shown (not deleted yet)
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

// What the person sends on "Confirm": every field as text (empty = none).
export const confirmSchema = z.object({
  fields: z.object(Object.fromEntries(BILL_FIELD_KEYS.map((key) => [key, z.string().max(200).nullish()])) as Record<BillField, z.ZodOptional<z.ZodNullable<z.ZodString>>>),
});
