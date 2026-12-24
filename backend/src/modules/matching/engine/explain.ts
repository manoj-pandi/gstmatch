// Plain-English text for each result: the reason, the small notes (flags) and a
// message the accountant can copy to the supplier. Fixed templates, no AI, and
// only facts we have: we can't see a GSTIN's status without the GST portal, so
// the text never says a GSTIN is cancelled or a supplier is at fault.

import type { BookBill, Flag, PortalInvoice } from "./types.js";

const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

// "2026-11" -> "November 2026"
export const monthName = (month: string) => {
  const [year, number] = month.split("-").map(Number);
  return `${MONTH_NAMES[number - 1] ?? month} ${year}`;
};

// "2026-11-05" -> "05/11/2026"
export const showDate = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

// Indian digit grouping from whole paise, with integers only:
// 12345678 -> "₹1,23,456.78", 1234500 -> "₹12,345"
export const inr = (paise: number) => {
  const sign = paise < 0 ? "-" : "";
  const abs = Math.abs(Math.round(paise));
  const rupees = String(Math.floor(abs / 100));
  const fraction = abs % 100;
  const last3 = rupees.slice(-3);
  const rest = rupees.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  const grouped = rest ? `${rest},${last3}` : last3;
  return `${sign}₹${grouped}${fraction ? `.${String(fraction).padStart(2, "0")}` : ""}`;
};

export const taxOf = (row: { igst: number; cgst: number; sgst: number; cess: number }) => row.igst + row.cgst + row.sgst + row.cess;

// ---------- flags ----------

const DAYS_ALLOWED = 3;
const daysBetween = (a: string, b: string) => Math.abs(Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000;

// Notes about a 2B invoice on its own (matched or not).
export const invoiceFlags = (invoice: PortalInvoice, month: string): Flag[] => {
  const flags: Flag[] = [];
  const invoiceMonth = invoice.documentDate.slice(0, 7);
  if (invoiceMonth < month) {
    flags.push({
      code: "earlier_month",
      text: `${monthName(invoiceMonth).split(" ")[0]} bill filed in ${monthName(month)}: claim it this month.`,
    });
  }
  if (!invoice.itcAvailable) {
    flags.push({
      code: "itc_not_available",
      text: `GSTR-2B says ITC isn’t available for this invoice${invoice.itcReason ? ` (portal reason: ${invoice.itcReason})` : ""}.`,
    });
  }
  if (invoice.reverseCharge) {
    flags.push({ code: "reverse_charge", text: "Reverse charge: you pay this GST yourself, then claim it." });
  }
  return flags;
};

// Notes about a bill paired with a 2B invoice.
export const pairFlags = (bill: BookBill, invoice: PortalInvoice, month: string, matched: boolean): Flag[] => {
  const flags = invoiceFlags(invoice, month);
  const bookNo = (bill.invoiceNo ?? "").trim().toUpperCase();
  if (bookNo !== invoice.documentNo.trim().toUpperCase()) {
    flags.push({
      code: "number_written_differently",
      text: `Written as “${bill.invoiceNo?.trim()}” in your books and “${invoice.documentNo}” in GSTR-2B.`,
    });
  }
  const gap = Math.abs(taxOf(bill) - taxOf(invoice));
  if (matched && gap > 0) {
    flags.push({ code: "rounding", text: `GST differs by ${inr(gap)}, within the ₹1 allowed for rounding.` });
  }
  if (bill.invoiceDate && daysBetween(bill.invoiceDate, invoice.documentDate) > DAYS_ALLOWED) {
    flags.push({
      code: "date_differs",
      text: `Dates differ: ${showDate(bill.invoiceDate)} in your books, ${showDate(invoice.documentDate)} in GSTR-2B.`,
    });
  }
  return flags;
};

// ---------- reasons ----------

export const reasons = {
  exact: (portalTax: number) => `Matched. Same supplier, invoice number and GST (${inr(portalTax)}).`,

  leadingZerosMatched: (bookNo: string, portalNo: string) =>
    `Matched with medium confidence: “${bookNo}” and “${portalNo}” are the same number once leading zeros are ignored.`,

  taxMismatch: (bookTax: number, portalTax: number, atRisk: number) => {
    const gap = Math.abs(bookTax - portalTax);
    const base = `GST doesn’t match: ${inr(bookTax)} in your books, ${inr(portalTax)} in GSTR-2B (${inr(gap)} ${bookTax > portalTax ? "more" : "less"} in your books).`;
    return atRisk > 0 ? `${base} You can claim only ${inr(portalTax)}, so ${inr(atRisk)} is at risk.` : base;
  },

  leadingZerosMismatch: (bookNo: string, portalNo: string, bookTax: number, portalTax: number, atRisk: number) =>
    `Probably the same invoice (“${bookNo}” and “${portalNo}” differ only in leading zeros). ${reasons.taxMismatch(bookTax, portalTax, atRisk)}`,

  samePan: (bookGstin: string, portalGstin: string) =>
    `Filed from a different GSTIN of the same business: ${portalGstin} in GSTR-2B, ${bookGstin} in your books.`,

  notIn2b: (month: string) =>
    `Not in GSTR-2B for ${monthName(month)}. The supplier may not have filed it yet, or filed it with different details.`,

  amended: (month: string) =>
    `An amended invoice (B2BA) with this number is in GSTR-2B for ${monthName(month)}. Amendments aren’t matched yet, so check this bill by hand.`,

  noInvoiceNo: () => "No invoice number in your books, so it couldn’t be compared with GSTR-2B.",

  badGstin: (gstin: string | null, month: string) =>
    gstin
      ? `Not found in GSTR-2B for ${monthName(month)}. The supplier GSTIN in your books (${gstin}) isn’t a valid GSTIN, so check it first.`
      : `Not found in GSTR-2B for ${monthName(month)}. There’s no supplier GSTIN in your books for this bill.`,

  notInBooks: () => "In GSTR-2B, but not in your books. Check whether you received this bill and add it to your purchase register.",

  duplicate: (firstRow: number) => `Duplicate bill – counted once. The same supplier and invoice number is on row ${firstRow} of your books.`,
  duplicateNoNumber: (firstRow: number) =>
    `Duplicate bill – counted once. Another uploaded file has a bill from the same supplier with the same date and amounts, and no invoice number (row ${firstRow}).`,
};

// ---------- supplier messages ----------

type MessageFacts = {
  client: { name: string; gstin: string };
  month: string;
  supplierName: string | null;
  invoiceNo: string | null;
  invoiceDate: string | null;
  total: number | null;
  bookTax: number;
};

const greeting = (name: string | null) => (name ? `Hello ${name},` : "Hello,");
const signOff = (client: { name: string }) => `Thank you,\n${client.name}`;
const whichInvoice = (facts: MessageFacts) =>
  [facts.invoiceNo ? `invoice ${facts.invoiceNo}` : "invoice", facts.invoiceDate ? `dated ${showDate(facts.invoiceDate)}` : null].filter(Boolean).join(" ");
const intro = (facts: MessageFacts) => `This is ${facts.client.name} (GSTIN ${facts.client.gstin}).`;

export const supplierMessages = {
  missing: (facts: MessageFacts) => {
    const amount = facts.total !== null ? ` for ${inr(facts.total)} (GST ${inr(facts.bookTax)})` : ` (GST ${inr(facts.bookTax)})`;
    return [
      greeting(facts.supplierName),
      "",
      `${intro(facts)} Your ${whichInvoice(facts)}${amount} isn’t showing in our GSTR-2B for ${monthName(facts.month)}.`,
      "",
      `Could you please check that it’s included in your GSTR-1 with our GSTIN ${facts.client.gstin}? We can claim the credit only once it appears.`,
      "",
      signOff(facts.client),
    ].join("\n");
  },

  taxMismatch: (facts: MessageFacts, portalTax: number) =>
    [
      greeting(facts.supplierName),
      "",
      `${intro(facts)} For your ${whichInvoice(facts)}, our books show GST of ${inr(facts.bookTax)}, but our GSTR-2B for ${monthName(facts.month)} shows ${inr(portalTax)}.`,
      "",
      "Could you please check the GST on this invoice and correct it in your next GSTR-1, or send us a corrected invoice?",
      "",
      signOff(facts.client),
    ].join("\n"),

  samePan: (facts: MessageFacts, bookGstin: string, portalGstin: string) =>
    [
      greeting(facts.supplierName),
      "",
      `${intro(facts)} Your ${whichInvoice(facts)} appears in our GSTR-2B under your GSTIN ${portalGstin}, but the invoice we have shows GSTIN ${bookGstin}.`,
      "",
      "Could you please confirm which GSTIN is correct, and correct either the invoice or your GSTR-1?",
      "",
      signOff(facts.client),
    ].join("\n"),
};
