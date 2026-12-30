import { checkGstin, GST_STATES } from "../../lib/gstin.js";
import { monthLabel, parseAmount, parseDate } from "../uploads/parsers/cells.js";
import { type AiAnswer, type AiField, BILL_FIELD_KEYS, type BillField, type Confidence, MONEY_FIELDS, type ReadField, type ReadFields } from "./schema.js";

// High / Medium / Low for each field the AI read: our own rules first, plus
// what the AI said it found hard to read. Pure (no database, no AI), so every
// rule has a test. No fake-precise percentages: three plain levels and a reason.
//   Low    missing, the AI marked it unclear, a GSTIN that fails its check,
//          a date that can't be read or is outside the month, CGST ≠ SGST on an
//          intra-state bill, taxable + taxes ≠ total, a confusable character
//   Medium read, but a soft check is off (IGST on a same-state bill, ...)
//   High   everything else

const TOLERANCE_PAISE = 100; // ₹1, as in matching
// a bill can't be checked without these
const REQUIRED: BillField[] = ["supplierName", "supplierGstin", "invoiceNo", "invoiceDate", "taxableValue", "total"];
// taxes left blank on a bill simply aren't charged (an intra-state bill has no IGST)
const ZERO_IF_BLANK: BillField[] = ["igst", "cgst", "sgst", "cess"];

const CONFUSABLE: [RegExp, string][] = [
  [/[O0]/, "“O” and “0”"],
  [/[Il1]/, "“l”, “I” and “1”"],
  [/[S5]/, "“S” and “5”"],
  [/[B8]/, "“B” and “8”"],
];

const rank: Record<Confidence, number> = { high: 0, medium: 1, low: 2 };

const showRupees = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const showDate = (iso: string) => iso.split("-").reverse().join("/");

export type BillContext = { month: string; clientGstin: string };

export type Assessed = { fields: ReadFields; needsReview: boolean };

// canonical text for one field, or a reason it couldn't be understood
const normalise = (key: BillField, raw: string | null): { value: string | null; problem?: string } => {
  if (raw === null) return { value: null };
  if (MONEY_FIELDS.includes(key)) {
    const amount = parseAmount(raw);
    if (!amount) return { value: null };
    if (!amount.ok || amount.paise < 0) return { value: null, problem: `“${raw}” isn't an amount.` };
    return { value: (amount.paise / 100).toFixed(2) };
  }
  if (key === "invoiceDate") {
    const iso = parseDate(raw);
    return iso ? { value: iso } : { value: null, problem: `The date “${raw}” couldn't be read.` };
  }
  if (key === "supplierGstin") return { value: raw.replace(/\s+/g, "").toUpperCase() };
  return { value: raw };
};

export const paiseOf = (field: ReadField | undefined) => {
  const amount = field?.value ? parseAmount(field.value) : null;
  return amount?.ok ? amount.paise : 0;
};

// an unclear invoice number with a look-alike character says which ones
const confusableReason = (key: BillField, value: string | null) => {
  if (key !== "invoiceNo" || !value) return null;
  const pair = CONFUSABLE.find(([pattern]) => pattern.test(value));
  return pair ? `${pair[1]} look alike in the invoice number. Please check it.` : null;
};

export const assessBill = (answer: AiAnswer, context: BillContext): Assessed => {
  const fields = {} as ReadFields;
  // raise a field's level (never lower it) and keep the first, most specific reason
  const flag = (key: BillField, level: Confidence, reason: string) => {
    const field = fields[key];
    if (rank[level] > rank[field.confidence]) {
      field.confidence = level;
      field.reason = reason;
    } else if (level === field.confidence && !field.reason) {
      field.reason = reason;
    }
  };

  for (const key of BILL_FIELD_KEYS) {
    const ai: AiField = answer.fields[key] ?? { value: null, seen: null, unclear: false, why: null };
    const { value, problem } = normalise(key, ai.value);
    fields[key] = { value, seen: ai.seen, confidence: "high", reason: null };
    if (problem) flag(key, "low", problem);
    if (value === null && REQUIRED.includes(key) && !problem) flag(key, "low", "Not found on the bill. Type it in.");
    if (value === null && ZERO_IF_BLANK.includes(key)) fields[key].value = "0.00";
    if (ai.unclear) flag(key, "low", ai.why ? sentence(ai.why) : (confusableReason(key, value) ?? "Hard to read on the bill. Please check it."));
  }

  // GSTIN check digit
  const gstin = fields.supplierGstin.value;
  const gstinCheck = gstin ? checkGstin(gstin) : null;
  if (gstinCheck && !gstinCheck.ok) flag("supplierGstin", "low", `${gstinCheck.message}`);

  // the invoice number as printed vs. as read ("KLC/1l8/26" read as "KLC/118/26")
  const invoice = fields.invoiceNo;
  if (invoice.value && invoice.seen && invoice.seen.replace(/\s+/g, "") !== invoice.value.replace(/\s+/g, "")) {
    flag("invoiceNo", "low", `The bill shows “${invoice.seen}”, read as “${invoice.value}”. Please confirm.`);
  }

  // date inside the month
  const date = fields.invoiceDate.value;
  if (date && date.slice(0, 7) !== context.month) {
    flag("invoiceDate", "low", `${showDate(date)} is outside ${monthLabel(context.month)}. Check the date (an older bill filed late is fine).`);
  }

  // tax rules, by the supplier's and the client's states
  const igst = paiseOf(fields.igst);
  const cgst = paiseOf(fields.cgst);
  const sgst = paiseOf(fields.sgst);
  const cess = paiseOf(fields.cess);
  const supplierState = gstinCheck?.ok ? gstinCheck.stateCode : null;
  const clientState = context.clientGstin.slice(0, 2);
  const sameState = supplierState !== null && supplierState === clientState;

  if ((cgst > 0 || sgst > 0) && Math.abs(cgst - sgst) > TOLERANCE_PAISE && (sameState || supplierState === null)) {
    const reason = `CGST (${showRupees(cgst)}) and SGST (${showRupees(sgst)}) should be equal on a bill from your own state.`;
    flag("cgst", "low", reason);
    flag("sgst", "low", reason);
  }
  if (igst > 0 && sameState) {
    flag("igst", "medium", `IGST is charged, but the supplier is in ${GST_STATES[clientState] ?? "your state"} like you. Bills from your own state usually have CGST + SGST.`);
  }
  if ((cgst > 0 || sgst > 0) && supplierState !== null && !sameState) {
    const reason = `The supplier is in ${GST_STATES[supplierState] ?? "another state"}. Bills from another state usually have IGST, not CGST + SGST.`;
    flag("cgst", "medium", reason);
    flag("sgst", "medium", reason);
  }

  // taxable + taxes = total
  const taxable = fields.taxableValue.value ? paiseOf(fields.taxableValue) : null;
  const total = fields.total.value ? paiseOf(fields.total) : null;
  if (taxable !== null && total !== null) {
    const expected = taxable + igst + cgst + sgst + cess;
    if (Math.abs(expected - total) > TOLERANCE_PAISE) {
      flag("total", "low", `Taxable value + GST is ${showRupees(expected)}, but the total reads ${showRupees(total)}.`);
    }
  }

  const needsReview = BILL_FIELD_KEYS.some((key) => fields[key].confidence === "low");
  return { fields, needsReview };
};

// the AI's few words, as a sentence
const sentence = (text: string) => {
  const trimmed = text.trim().replace(/\s+/g, " ");
  const capital = trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
  return /[.!?]$/.test(capital) ? capital : `${capital}.`;
};
