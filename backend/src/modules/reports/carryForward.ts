import { db } from "../../db.js";
import type { MatchRun } from "../../generated/prisma/client.js";
import { normaliseInvoiceNo } from "../matching/engine/normalise.js";
import { monthLabel } from "../uploads/parsers/cells.js";

// "At risk now". A bill that was missing in GSTR-2B in one month counts as
// resolved when the same invoice (same supplier GSTIN + same normalised
// invoice number) shows up in a LATER month's GSTR-2B for the same client:
// the supplier filed it late, so the credit comes back.
// Worked out every time a report is read, so old results are never rewritten.

export type Resolution = { month: string; monthLabel: string };

type MonthRef = { id: string; month: string };
type MissingRef = { id: string; periodId: string; supplierGstin: string | null; invoiceNo: string | null };

const keyOf = (gstin: string | null, invoiceNo: string | null) => {
  const number = invoiceNo ? normaliseInvoiceNo(invoiceNo) : "";
  const supplier = gstin?.trim().toUpperCase();
  return supplier && number ? `${supplier}|${number}` : null;
};

// result id -> the first later month whose GSTR-2B has that invoice
export const findResolutions = async (months: MonthRef[], missing: MissingRef[]) => {
  const resolved = new Map<string, Resolution>();
  const gstins = [...new Set(missing.map((row) => row.supplierGstin?.trim().toUpperCase()).filter((value): value is string => Boolean(value)))];
  if (gstins.length === 0) return resolved;

  const monthOf = new Map(months.map((ref) => [ref.id, ref.month]));
  const invoices = await db.gstr2bInvoice.findMany({
    where: { periodId: { in: months.map((ref) => ref.id) }, section: { in: ["b2b", "b2ba"] }, supplierGstin: { in: gstins } },
    select: { periodId: true, supplierGstin: true, documentNo: true },
  });

  // invoice -> the months whose GSTR-2B has it
  const seenIn = new Map<string, string[]>();
  for (const invoice of invoices) {
    const key = keyOf(invoice.supplierGstin, invoice.documentNo);
    const month = monthOf.get(invoice.periodId);
    if (!key || !month) continue;
    seenIn.set(key, [...(seenIn.get(key) ?? []), month]);
  }

  for (const row of missing) {
    const key = keyOf(row.supplierGstin, row.invoiceNo);
    const month = monthOf.get(row.periodId);
    if (!key || !month) continue;
    // "2026-12" > "2026-11": month strings sort in time order
    const later = (seenIn.get(key) ?? []).filter((candidate) => candidate > month).sort()[0];
    if (later) resolved.set(row.id, { month: later, monthLabel: monthLabel(later) });
  }
  return resolved;
};

// The finished run each month's report shows: the latest one. (Older runs are
// deleted when a new one finishes; while a new run is going, the previous
// finished run is still the report.)
export const latestDoneRuns = async (periodIds: string[]) => {
  const latest = new Map<string, MatchRun>();
  if (periodIds.length === 0) return latest;
  const runs = await db.matchRun.findMany({ where: { periodId: { in: periodIds }, status: "done" }, orderBy: { createdAt: "desc" } });
  for (const run of runs) if (!latest.has(run.periodId)) latest.set(run.periodId, run);
  return latest;
};
