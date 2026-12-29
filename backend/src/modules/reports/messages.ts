import { inr, monthName, showDate } from "../matching/engine/explain.js";
import type { Bucket, Rule } from "../matching/engine/types.js";

// One message per supplier that lists every problem with their bills this month,
// plus a plain-words version for the business owner's shared page.
// Fixed templates, no AI, and only facts we have: we never say a GSTIN is
// cancelled or that a supplier is at fault, because we can't check that.
// Money is whole paise.

export type IssueRow = {
  id: string;
  bucket: Bucket;
  rule: Rule;
  supplierName: string | null;
  supplierGstin: string | null;
  invoiceNo: string | null;
  invoiceDate: string | null;
  bookTax: number;
  portalTax: number | null;
  amountAtRisk: number;
  // same_pan only: the GSTIN the supplier filed from
  portalGstin: string | null;
};

export type SupplierIssue = {
  resultId: string;
  invoiceNo: string | null;
  invoiceDate: string | null;
  bucket: Bucket;
  amountAtRisk: number;
  // for the supplier (in the message)
  text: string;
  // for the business owner (shared page)
  plain: string;
};

export type SupplierGroup = {
  key: string;
  supplierName: string | null;
  supplierGstin: string | null;
  amountAtRisk: number;
  issues: SupplierIssue[];
  subject: string;
  message: string;
};

type Context = { client: { name: string; gstin: string }; month: string };

const which = (row: IssueRow) => {
  const date = row.invoiceDate ? ` dated ${showDate(row.invoiceDate)}` : "";
  return row.invoiceNo ? `Invoice ${row.invoiceNo}${date}` : `A bill${date} with no invoice number in our books`;
};

// For the supplier: what we found and what we ask them to do.
const issueText = (row: IssueRow, context: Context) => {
  if (row.bucket === "mismatch" && row.rule === "same_pan") {
    return `${which(row)}: it appears in our GSTR-2B under your GSTIN ${row.portalGstin ?? "(another GSTIN)"}, but the invoice we have shows GSTIN ${row.supplierGstin ?? "(none)"}. Please confirm which GSTIN is correct, and correct either the invoice or your GSTR-1.`;
  }
  if (row.bucket === "mismatch") {
    return `${which(row)}: our books show GST of ${inr(row.bookTax)}, but our GSTR-2B shows ${inr(row.portalTax ?? 0)}. Please check the GST and correct it in your next GSTR-1, or send us a corrected invoice.`;
  }
  if (!row.invoiceNo) {
    return `${which(row)} (GST ${inr(row.bookTax)}): we couldn’t find it in our GSTR-2B. Please send us the invoice number and check that it’s included in your GSTR-1.`;
  }
  return `${which(row)} (GST ${inr(row.bookTax)}): it isn’t showing in our GSTR-2B. Please check that it’s included in your GSTR-1 with our GSTIN ${context.client.gstin}.`;
};

// For the business owner: one short sentence, no jargon beyond "GSTR-2B".
const plainText = (row: IssueRow) => {
  const bill = row.invoiceNo ? `Bill ${row.invoiceNo}` : "A bill with no invoice number";
  if (row.bucket === "mismatch" && row.rule === "same_pan") {
    return `${bill}: they filed it from another of their GST numbers, not the one on your bill.`;
  }
  if (row.bucket === "mismatch") {
    return `${bill}: your bill shows GST of ${inr(row.bookTax)}, but they filed ${inr(row.portalTax ?? 0)}.`;
  }
  if (!row.invoiceNo) return `${bill}${row.invoiceDate ? ` (${showDate(row.invoiceDate)})` : ""} couldn’t be checked. Ask the supplier for the invoice number.`;
  return `${bill} isn’t in your GSTR-2B yet. They may not have filed it.`;
};

const keyOf = (row: IssueRow) => row.supplierGstin ?? (row.supplierName ? `name:${row.supplierName.trim().toLowerCase()}` : "unknown");

export const supplierSubject = (context: Context) => `GST invoices to check – ${context.client.name} – ${monthName(context.month)}`;

const buildMessage = (group: { supplierName: string | null; issues: SupplierIssue[] }, context: Context) => {
  const count = group.issues.length;
  const lead =
    count === 1
      ? `we found one of your invoices that needs a look:`
      : `we found ${count} of your invoices that need a look:`;
  const items = count === 1 ? [group.issues[0].text] : group.issues.map((issue, index) => `${index + 1}. ${issue.text}`);
  return [
    group.supplierName ? `Hello ${group.supplierName},` : "Hello,",
    "",
    `This is ${context.client.name} (GSTIN ${context.client.gstin}). While checking our GSTR-2B for ${monthName(context.month)}, ${lead}`,
    "",
    ...items.flatMap((item, index) => (index === 0 ? [item] : ["", item])),
    "",
    "Thank you,",
    context.client.name,
    `GSTIN ${context.client.gstin}`,
  ].join("\n");
};

// Mismatch and missing-in-2B rows grouped by supplier, biggest amount at risk first.
export const groupBySupplier = (rows: IssueRow[], context: Context): SupplierGroup[] => {
  const groups = new Map<string, { supplierName: string | null; supplierGstin: string | null; rows: IssueRow[] }>();
  for (const row of rows) {
    if (row.bucket !== "mismatch" && row.bucket !== "missing_in_2b") continue;
    const key = keyOf(row);
    const group = groups.get(key) ?? { supplierName: null, supplierGstin: row.supplierGstin, rows: [] };
    group.supplierName ??= row.supplierName;
    group.rows.push(row);
    groups.set(key, group);
  }

  const list = [...groups.entries()].map(([key, group]) => {
    const issues = group.rows.map((row) => ({
      resultId: row.id,
      invoiceNo: row.invoiceNo,
      invoiceDate: row.invoiceDate,
      bucket: row.bucket,
      amountAtRisk: row.amountAtRisk,
      text: issueText(row, context),
      plain: plainText(row),
    }));
    return {
      key,
      supplierName: group.supplierName,
      supplierGstin: group.supplierGstin,
      amountAtRisk: issues.reduce((sum, issue) => sum + issue.amountAtRisk, 0),
      issues,
      subject: supplierSubject(context),
      message: buildMessage({ supplierName: group.supplierName, issues }, context),
    };
  });
  return list.sort(
    (a, b) => b.amountAtRisk - a.amountAtRisk || (a.supplierName ?? "").localeCompare(b.supplierName ?? "") || a.key.localeCompare(b.key),
  );
};
