import type { Writable } from "node:stream";
import ExcelJS from "exceljs";
import { db } from "../../db.js";
import type { MatchResult } from "../../generated/prisma/client.js";
import { rupees, toPaise } from "../../lib/money.js";
import type { Bucket, Flag, Rule } from "../matching/engine/types.js";
import { monthLabel } from "../uploads/parsers/cells.js";
import { findOwnPeriod } from "../uploads/service.js";
import { loadReport, type ReportData } from "./service.js";

// GET /api/periods/:id/report.xlsx: the whole report as an Excel file, streamed
// to the browser (nothing is written to disk).
// Sheets: Summary · All results · Supplier messages · Duplicates.

// ---------- formula injection ----------

// Supplier names and invoice numbers come from uploaded files. A cell such as
// =HYPERLINK(...) or +cmd|... could run as a formula when someone opens the file
// (or copies it into a CSV). Text that starts like a formula gets a leading
// apostrophe, so it is always shown as plain text.
const LOOKS_LIKE_FORMULA = /^(?:[=+\-@\t\r\n]|\s+[=+\-@])/;

export const safeText = (value: string | null | undefined): string | null => {
  if (value === null || value === undefined) return null;
  return LOOKS_LIKE_FORMULA.test(value) ? `'${value}` : value;
};

// ---------- formats ----------

// Indian grouping (₹1,23,45,678.00): Excel number formats can't group by 2s,
// so sizes over a lakh and a crore get their own section.
export const INR_FORMAT = '[>=10000000]"₹"##\\,##\\,##\\,##0.00;[>=100000]"₹"##\\,##\\,##0.00;"₹"#,##0.00';
const DATE_FORMAT = "dd/mm/yyyy";
const DATETIME_FORMAT = "dd/mm/yyyy hh:mm";

const BUCKET_LABELS: Record<Bucket, string> = {
  matched: "Matched",
  mismatch: "Mismatch",
  missing_in_2b: "Missing in 2B",
  only_in_2b: "Only in 2B",
};

const RULE_LABELS: Record<Rule, string> = {
  exact: "Exact match",
  tax_mismatch: "GST differs",
  leading_zeros: "Same number, leading zeros differ",
  same_pan: "Filed from another GSTIN (same PAN)",
  not_in_2b: "Not in GSTR-2B",
  not_in_books: "Not in your books",
  duplicate: "Duplicate bill",
};

const money = (value: unknown) => (value === null || value === undefined ? null : rupees(toPaise(value)));

// "Acme Traders & Co." -> "Acme_Traders_Co": safe in every file system and header
export const reportFileName = (clientName: string, month: string) => {
  const name = clientName.replace(/[^A-Za-z0-9-]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 60) || "Client";
  return `GSTMatch_${name}_${month}.xlsx`;
};

type Column = { header: string; key: string; width: number; numFmt?: string; wrap?: boolean };

const addSheet = (workbook: ExcelJS.stream.xlsx.WorkbookWriter, name: string, columns: Column[], freeze = true) => {
  const sheet = workbook.addWorksheet(name, { views: freeze ? [{ state: "frozen", ySplit: 1 }] : [] });
  sheet.columns = columns.map((column) => ({
    header: column.header,
    key: column.key,
    width: column.width,
    style: {
      ...(column.numFmt && { numFmt: column.numFmt }),
      alignment: { vertical: "top", ...(column.wrap && { wrapText: true }) },
    },
  }));
  const header = sheet.getRow(1);
  header.font = { bold: true };
  header.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEEF2FF" } };
  if (freeze) sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } };
  return sheet;
};

const writeSummary = (workbook: ExcelJS.stream.xlsx.WorkbookWriter, data: ReportData) => {
  const { totals } = data;
  const sheet = addSheet(
    workbook,
    "Summary",
    [
      { header: "Item", key: "label", width: 34 },
      { header: "Value", key: "value", width: 60, wrap: true },
    ],
    false,
  );
  const add = (label: string, value: string | number | Date | null, numFmt?: string) => {
    const row = sheet.addRow({ label, value: typeof value === "string" ? safeText(value) : value });
    if (numFmt) row.getCell(2).numFmt = numFmt;
    row.getCell(2).alignment = { horizontal: "left", vertical: "top", wrapText: true };
    row.commit();
  };
  const blank = () => sheet.addRow({}).commit();

  add("Client", data.client.name);
  add("GSTIN", data.client.gstin);
  add("Month", monthLabel(data.period.month));
  add("Matched at", data.run.finishedAt ?? null, DATETIME_FORMAT);
  if (data.run.stale) add("Note", "The files changed after this match. Match again to update these numbers.");
  blank();
  add("Safe to claim", rupees(totals.safeToClaimPaise), INR_FORMAT);
  add("Credit at risk when matched", rupees(totals.atRiskPaise), INR_FORMAT);
  add("Credit at risk now", rupees(data.atRiskNowPaise), INR_FORMAT);
  add("ITC not available (per GSTR-2B)", rupees(totals.itcNotAvailablePaise), INR_FORMAT);
  blank();
  add("Bills in your books", totals.billsCompared - totals.duplicates);
  add("Invoices in GSTR-2B", totals.invoicesCompared);
  add("Matched", totals.counts.matched);
  add("Mismatch", totals.counts.mismatch);
  add("Missing in 2B", totals.counts.missing_in_2b);
  add("Only in 2B", totals.counts.only_in_2b);
  add("Duplicates counted once", totals.duplicates);
  add("Suppliers to message", data.groups.length);
  if (data.resolutions.size > 0) {
    add("Found in a later GSTR-2B", `${data.resolutions.size} bill${data.resolutions.size === 1 ? "" : "s"} missing this month turned up later`);
  }
  if (totals.notUsed.cdnr > 0) add("Not matched yet", `${totals.notUsed.cdnr} credit/debit note(s) in GSTR-2B`);
  if (totals.notUsed.b2ba > 0) add("Not matched yet", `${totals.notUsed.b2ba} amended invoice(s) (B2BA) in GSTR-2B`);
  blank();
  add("Made with", "GSTMatch. Matching rules are fixed and listed in the app; no AI was used for these results.");
  sheet.commit();
};

const writeResults = (workbook: ExcelJS.stream.xlsx.WorkbookWriter, data: ReportData, rows: MatchResult[]) => {
  const sheet = addSheet(workbook, "All results", [
    { header: "Status", key: "status", width: 15 },
    { header: "Supplier", key: "supplier", width: 30 },
    { header: "Supplier GSTIN", key: "gstin", width: 18 },
    { header: "Invoice no", key: "invoiceNo", width: 18 },
    { header: "Invoice date", key: "invoiceDate", width: 13, numFmt: DATE_FORMAT },
    { header: "GST in your books", key: "bookTax", width: 17, numFmt: INR_FORMAT },
    { header: "GST in GSTR-2B", key: "portalTax", width: 17, numFmt: INR_FORMAT },
    { header: "Amount at risk", key: "atRisk", width: 16, numFmt: INR_FORMAT },
    { header: "Found later in", key: "resolvedIn", width: 16 },
    { header: "Rule", key: "rule", width: 30 },
    { header: "Confidence", key: "confidence", width: 12 },
    { header: "Notes", key: "notes", width: 50, wrap: true },
    { header: "Why", key: "why", width: 70, wrap: true },
  ]);
  for (const row of rows) {
    sheet
      .addRow({
        status: BUCKET_LABELS[row.bucket as Bucket],
        supplier: safeText(row.supplierName),
        gstin: safeText(row.supplierGstin),
        invoiceNo: safeText(row.invoiceNo),
        invoiceDate: row.invoiceDate,
        bookTax: money(row.bookTax),
        portalTax: money(row.portalTax),
        atRisk: money(row.amountAtRisk),
        resolvedIn: data.resolutions.get(row.id)?.monthLabel ?? null,
        rule: RULE_LABELS[row.ruleMatched as Rule] ?? row.ruleMatched,
        confidence: row.confidence === "high" ? "High" : "Medium",
        notes: safeText(((row.flags ?? []) as unknown as Flag[]).map((flag) => flag.text).join(" · ") || null),
        why: safeText(row.reasonText),
      })
      .commit();
  }
  sheet.commit();
};

const writeMessages = (workbook: ExcelJS.stream.xlsx.WorkbookWriter, data: ReportData) => {
  const sheet = addSheet(workbook, "Supplier messages", [
    { header: "Supplier", key: "supplier", width: 30 },
    { header: "Supplier GSTIN", key: "gstin", width: 18 },
    { header: "Invoices", key: "invoices", width: 10 },
    { header: "Amount at risk", key: "atRisk", width: 16, numFmt: INR_FORMAT },
    { header: "Email subject", key: "subject", width: 44, wrap: true },
    { header: "Message", key: "message", width: 90, wrap: true },
  ]);
  for (const group of data.groups) {
    sheet
      .addRow({
        supplier: safeText(group.supplierName),
        gstin: safeText(group.supplierGstin),
        invoices: group.issues.length,
        atRisk: rupees(group.amountAtRisk),
        subject: safeText(group.subject),
        message: safeText(group.message),
      })
      .commit();
  }
  sheet.commit();
};

const writeDuplicates = (workbook: ExcelJS.stream.xlsx.WorkbookWriter, rows: MatchResult[]) => {
  const sheet = addSheet(workbook, "Duplicates", [
    { header: "Supplier", key: "supplier", width: 30 },
    { header: "Supplier GSTIN", key: "gstin", width: 18 },
    { header: "Invoice no", key: "invoiceNo", width: 18 },
    { header: "Invoice date", key: "invoiceDate", width: 13, numFmt: DATE_FORMAT },
    { header: "GST in your books", key: "bookTax", width: 17, numFmt: INR_FORMAT },
    { header: "Counted under", key: "status", width: 15 },
    { header: "Why", key: "why", width: 80, wrap: true },
  ]);
  for (const row of rows) {
    sheet
      .addRow({
        supplier: safeText(row.supplierName),
        gstin: safeText(row.supplierGstin),
        invoiceNo: safeText(row.invoiceNo),
        invoiceDate: row.invoiceDate,
        bookTax: money(row.bookTax),
        status: BUCKET_LABELS[row.bucket as Bucket],
        why: safeText(row.reasonText),
      })
      .commit();
  }
  sheet.commit();
};

export const writeReportWorkbook = async (data: ReportData, rows: MatchResult[], out: Writable) => {
  const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({ stream: out, useStyles: true, useSharedStrings: false });
  workbook.creator = "GSTMatch";
  workbook.created = new Date();
  writeSummary(workbook, data);
  writeResults(workbook, data, rows.filter((row) => row.counted));
  writeMessages(workbook, data);
  writeDuplicates(workbook, rows.filter((row) => !row.counted));
  await workbook.commit();
};

// Everything is read before the first byte is sent, so a 404/409 is still a
// normal { error } reply rather than a broken download.
export const prepareReportExcel = async (ownerId: string, periodId: string) => {
  const { period, client } = await findOwnPeriod(ownerId, periodId);
  const data = await loadReport(period, client);
  const rows = await db.matchResult.findMany({ where: { runId: data.run.id }, orderBy: { sortOrder: "asc" } });
  return { data, rows, fileName: reportFileName(client.name, period.month) };
};
