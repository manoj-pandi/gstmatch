import { db } from "../../db.js";
import type { Client, MatchResult, MatchRun, Period, Prisma } from "../../generated/prisma/client.js";
import { HttpError } from "../../lib/httpError.js";
import { rupees, toPaise } from "../../lib/money.js";
import { findOwnClient } from "../clients/service.js";
import type { Bucket, Flag, FlagCode, Rule, Totals } from "../matching/engine/types.js";
import { type PublicResult, RESULT_TABS, RESULTS_PAGE_SIZE, type ResultFlag, type ResultSort, type ResultTab, type ResultsQuery } from "../matching/schema.js";
import { isoDate, publicTotals, totalsOf } from "../matching/service.js";
import { monthLabel } from "../uploads/parsers/cells.js";
import { findOwnPeriod } from "../uploads/service.js";
import { findResolutions, latestDoneRuns, type Resolution } from "./carryForward.js";
import { groupBySupplier, type IssueRow, type SupplierGroup } from "./messages.js";
import type { ClientView, ReportListView, ReportRow, ReportStatus } from "./schema.js";

// Module 5: everything the Report, Reports, Excel and shared pages read.
// It only ever reads a month's latest finished run (Module 4 writes it).
// Ownership: findOwnPeriod / findOwnClient, so other users' data answers 404.

// ---------- one month's report ----------

export type ReportData = {
  period: Period;
  client: Client;
  run: MatchRun;
  totals: Totals;
  // mismatch + missing in 2B rows that are counted (duplicates left out)
  issues: IssueRow[];
  resolutions: Map<string, Resolution>;
  // issues still open (missing bills that a later GSTR-2B has are left out)
  groups: SupplierGroup[];
  resolvedPaise: number;
  atRiskNowPaise: number;
};

const issueOf = (row: MatchResult, portalGstins: Map<string, string>): IssueRow => ({
  id: row.id,
  bucket: row.bucket as Bucket,
  rule: row.ruleMatched as Rule,
  supplierName: row.supplierName,
  supplierGstin: row.supplierGstin,
  invoiceNo: row.invoiceNo,
  invoiceDate: isoDate(row.invoiceDate),
  bookTax: toPaise(row.bookTax),
  portalTax: row.portalTax === null ? null : toPaise(row.portalTax),
  amountAtRisk: toPaise(row.amountAtRisk),
  portalGstin: row.gstr2bInvoiceId ? (portalGstins.get(row.gstr2bInvoiceId) ?? null) : null,
});

export const loadReport = async (period: Period, client: Client): Promise<ReportData> => {
  const run = (await latestDoneRuns([period.id])).get(period.id);
  if (!run) throw new HttpError(409, "Matching hasn’t finished for this month yet.");
  const totals = totalsOf(run) as Totals;

  const rows = await db.matchResult.findMany({
    where: { runId: run.id, counted: true, bucket: { in: ["mismatch", "missing_in_2b"] } },
    orderBy: { sortOrder: "asc" },
  });
  // "filed from a different GSTIN" needs the GSTIN they filed from
  const samePanIds = rows.filter((row) => row.ruleMatched === "same_pan" && row.gstr2bInvoiceId).map((row) => row.gstr2bInvoiceId as string);
  const portalGstins = new Map(
    samePanIds.length
      ? (await db.gstr2bInvoice.findMany({ where: { id: { in: samePanIds } }, select: { id: true, supplierGstin: true } })).map((row) => [row.id, row.supplierGstin])
      : [],
  );
  const issues = rows.map((row) => issueOf(row, portalGstins));

  const months = await db.period.findMany({ where: { clientId: client.id }, select: { id: true, month: true } });
  const resolutions = await findResolutions(
    months,
    issues.filter((issue) => issue.bucket === "missing_in_2b").map((issue) => ({ ...issue, periodId: period.id })),
  );
  const open = issues.filter((issue) => !resolutions.has(issue.id));
  const resolvedPaise = issues.filter((issue) => resolutions.has(issue.id)).reduce((sum, issue) => sum + issue.amountAtRisk, 0);

  return {
    period,
    client,
    run,
    totals,
    issues,
    resolutions,
    groups: groupBySupplier(open, { client, month: period.month }),
    resolvedPaise,
    atRiskNowPaise: Math.max(0, totals.atRiskPaise - resolvedPaise),
  };
};

const billsInBooks = (totals: Totals) => totals.billsCompared - totals.duplicates;

// The numbers on the Report page's cards, after carry-forward.
const reportNumbers = (data: ReportData) => ({
  billsInBooks: billsInBooks(data.totals),
  // AI bill reading is Module 6; until then every bill comes from Excel or CSV
  aiBills: data.totals.aiBills ?? 0,
  excelBills: billsInBooks(data.totals) - (data.totals.aiBills ?? 0),
  atRiskNow: rupees(data.atRiskNowPaise),
  resolvedAmount: rupees(data.resolvedPaise),
  resolvedCount: data.resolutions.size,
  suppliersToMessage: data.groups.length,
});

const periodRef = (period: Period, client: Client) => ({
  id: period.id,
  month: period.month,
  monthLabel: monthLabel(period.month),
  status: period.status,
  client: { id: client.id, name: client.name, gstin: client.gstin },
});

// ---------- results: tabs, search, sort, filters, pages ----------

// flags that mean "look at this one yourself"
const CHECK_BY_EYE: FlagCode[] = ["date_differs", "amendment_in_2b", "no_invoice_number", "invalid_gstin"];

const FLAG_FILTERS: Record<ResultFlag, Prisma.MatchResultWhereInput> = {
  rounding: { flagCodes: { has: "rounding" } },
  earlier: { flagCodes: { has: "earlier_month" } },
  itc: { flagCodes: { has: "itc_not_available" } },
  check: { OR: [{ confidence: "medium" }, { flagCodes: { hasSome: CHECK_BY_EYE } }] },
};

// every sort ends with the books order, so pages never shuffle
const ORDER: Record<ResultSort, Prisma.MatchResultOrderByWithRelationInput[]> = {
  risk: [{ amountAtRisk: "desc" }, { sortOrder: "asc" }],
  date: [{ invoiceDate: { sort: "desc", nulls: "last" } }, { sortOrder: "asc" }],
  supplier: [{ supplierName: { sort: "asc", nulls: "last" } }, { sortOrder: "asc" }],
  order: [{ sortOrder: "asc" }],
};

const tabFilter = (tab: ResultTab): Prisma.MatchResultWhereInput =>
  tab === "all" ? { counted: true } : tab === "duplicates" ? { counted: false } : { counted: true, bucket: tab };

const searchFilter = (q: string): Prisma.MatchResultWhereInput => ({
  OR: [
    { supplierName: { contains: q, mode: "insensitive" } },
    { invoiceNo: { contains: q, mode: "insensitive" } },
    { supplierGstin: { contains: q.replace(/\s+/g, "").toUpperCase() } },
  ],
});

const toPublicResult = (row: MatchResult, resolution: Resolution | undefined, portalDate: string | null): PublicResult => ({
  id: row.id,
  bucket: row.bucket as Bucket,
  rule: row.ruleMatched as Rule,
  confidence: row.confidence,
  supplierGstin: row.supplierGstin,
  supplierName: row.supplierName,
  invoiceNo: row.invoiceNo,
  invoiceDate: isoDate(row.invoiceDate),
  bookTax: row.bookTax === null ? null : rupees(toPaise(row.bookTax)),
  portalTax: row.portalTax === null ? null : rupees(toPaise(row.portalTax)),
  amountAtRisk: rupees(toPaise(row.amountAtRisk)),
  counted: row.counted,
  flags: (row.flags ?? []) as unknown as Flag[],
  reasonText: row.reasonText,
  supplierMessage: row.supplierMessage,
  resolvedIn: resolution?.monthLabel ?? null,
  portalDate,
});

export const listResults = async (ownerId: string, periodId: string, query: ResultsQuery) => {
  const { period, client } = await findOwnPeriod(ownerId, periodId);
  const data = await loadReport(period, client);

  const filters = [...(query.q ? [searchFilter(query.q)] : []), ...query.flags.map((flag) => FLAG_FILTERS[flag])];
  const whereFor = (tab: ResultTab): Prisma.MatchResultWhereInput => ({
    runId: data.run.id,
    ...tabFilter(tab),
    ...(filters.length > 0 && { AND: filters }),
  });

  // counts per tab for the current search and filters
  const counted = await Promise.all(RESULT_TABS.map(async (tab) => [tab, await db.matchResult.count({ where: whereFor(tab) })] as const));
  const tabCounts = Object.fromEntries(counted) as Record<ResultTab, number>;
  const total = tabCounts[query.tab];
  const rows = await db.matchResult.findMany({
    where: whereFor(query.tab),
    orderBy: ORDER[query.sort],
    skip: (query.page - 1) * RESULTS_PAGE_SIZE,
    take: RESULTS_PAGE_SIZE,
  });
  // the 2B side's date, for this page only
  const invoiceIds = rows.flatMap((row) => (row.gstr2bInvoiceId ? [row.gstr2bInvoiceId] : []));
  const invoices = invoiceIds.length > 0 ? await db.gstr2bInvoice.findMany({ where: { id: { in: invoiceIds } }, select: { id: true, documentDate: true } }) : [];
  const portalDates = new Map(invoices.map((invoice) => [invoice.id, isoDate(invoice.documentDate)]));

  return {
    period: periodRef(period, client),
    runId: data.run.id,
    stale: data.run.stale,
    finishedAt: data.run.finishedAt?.toISOString() ?? null,
    totals: publicTotals(data.totals),
    report: reportNumbers(data),
    query: { tab: query.tab, q: query.q ?? "", sort: query.sort, flags: query.flags },
    tabCounts,
    page: query.page,
    pageSize: RESULTS_PAGE_SIZE,
    total,
    pages: Math.max(1, Math.ceil(total / RESULTS_PAGE_SIZE)),
    results: rows.map((row) => toPublicResult(row, data.resolutions.get(row.id), row.gstr2bInvoiceId ? (portalDates.get(row.gstr2bInvoiceId) ?? null) : null)),
  };
};

// ---------- supplier messages ----------

const publicGroup = (group: SupplierGroup) => ({
  ...group,
  amountAtRisk: rupees(group.amountAtRisk),
  issues: group.issues.map((issue) => ({ ...issue, amountAtRisk: rupees(issue.amountAtRisk) })),
});

export const supplierMessagesFor = async (ownerId: string, periodId: string) => {
  const { period, client } = await findOwnPeriod(ownerId, periodId);
  const data = await loadReport(period, client);
  return {
    period: periodRef(period, client),
    atRiskNow: rupees(data.atRiskNowPaise),
    resolvedCount: data.resolutions.size,
    suppliers: data.groups.map(publicGroup),
  };
};

// ---------- the business owner's view (shared link, preview, PDF) ----------

// Only what that page shows: no ids, no emails, nothing about other months.
export const buildClientView = (data: ReportData, extra: { sharedBy: string | null; expiresAt: Date | null }): ClientView => {
  const { counts } = data.totals;
  return {
    client: { name: data.client.name, gstin: data.client.gstin },
    month: data.period.month,
    monthLabel: monthLabel(data.period.month),
    sharedBy: extra.sharedBy,
    expiresAt: extra.expiresAt?.toISOString() ?? null,
    matchedAt: data.run.finishedAt?.toISOString() ?? null,
    numbers: {
      safeToClaim: rupees(data.totals.safeToClaimPaise),
      atRisk: rupees(data.atRiskNowPaise),
      billsInBooks: billsInBooks(data.totals),
      matched: counts.matched,
      needFix: data.groups.reduce((sum, group) => sum + group.issues.length, 0),
      onlyIn2b: counts.only_in_2b,
      resolved: data.resolutions.size,
    },
    suppliers: data.groups.map((group) => ({
      name: group.supplierName ?? "Unknown supplier",
      gstin: group.supplierGstin,
      amountAtRisk: rupees(group.amountAtRisk),
      kind: group.issues.every((issue) => issue.bucket === "missing_in_2b") ? "missing" : "mismatch",
      lines: group.issues.map((issue) => issue.plain),
    })),
  };
};

// "Preview what they see" and Download PDF, for the logged-in accountant
export const clientViewFor = async (ownerId: string, periodId: string) => {
  const { period, client } = await findOwnPeriod(ownerId, periodId);
  const data = await loadReport(period, client);
  const [owner, share] = await Promise.all([
    db.user.findUnique({ where: { id: ownerId } }),
    db.shareLink.findFirst({ where: { periodId: period.id, revokedAt: null }, orderBy: { createdAt: "desc" } }),
  ]);
  const active = share && share.expiresAt > new Date() ? share : null;
  return buildClientView(data, { sharedBy: owner?.name ?? null, expiresAt: active?.expiresAt ?? null });
};

// ---------- Reports: every month of one client ----------

const STATUS_LABELS: Record<Exclude<ReportStatus, "needs_action">, string> = {
  not_started: "Not started",
  files_uploaded: "Files uploaded",
  matching: "Matching",
  failed: "Failed",
  stale: "Files changed",
  report_ready: "Settled", // completed with the count below
  all_settled: "All settled",
};

// both "settled" states say Settled, so the pill matches the Settled filter
const statusLabelOf = (status: ReportStatus, waiting: number, onlyIn2b: number) => {
  if (status === "needs_action") return `Waiting on ${waiting} supplier${waiting === 1 ? "" : "s"}`;
  if (status === "report_ready") return `Settled · ${onlyIn2b} only in GSTR-2B`;
  return STATUS_LABELS[status];
};

const statusOfMonth = (period: Period, run: MatchRun | undefined, hasFiles: boolean, atRiskNow: number, onlyIn2b: number): ReportStatus => {
  if (period.status === "matching") return "matching";
  if (period.status === "failed") return "failed";
  if (!run) return period.status === "ready" || hasFiles ? "files_uploaded" : "not_started";
  if (run.stale) return "stale";
  if (atRiskNow > 0) return "needs_action";
  // nothing to chase suppliers for, but bills to find in your own books
  return onlyIn2b > 0 ? "report_ready" : "all_settled";
};

const rangeLabel = (months: string[]) => {
  if (months.length === 0) return "";
  const sorted = [...months].sort();
  const first = monthLabel(sorted[0]);
  const last = monthLabel(sorted[sorted.length - 1]);
  if (first === last) return first;
  const [firstName, firstYear] = first.split(" ");
  const [lastName, lastYear] = last.split(" ");
  return firstYear === lastYear ? `${firstName.slice(0, 3)} to ${lastName.slice(0, 3)} ${lastYear}` : `${firstName.slice(0, 3)} ${firstYear} to ${lastName.slice(0, 3)} ${lastYear}`;
};

export const listReports = async (ownerId: string, clientId: string): Promise<ReportListView> => {
  const client = await findOwnClient(ownerId, clientId);
  const periods = await db.period.findMany({ where: { clientId: client.id }, orderBy: { month: "desc" } });
  const ids = periods.map((period) => period.id);
  const doneRuns = await latestDoneRuns(ids);

  const drafts = periods.filter((period) => period.status === "draft").map((period) => period.id);
  const withFiles = new Set(drafts.length ? (await db.sourceFile.findMany({ where: { periodId: { in: drafts } } })).map((file) => file.periodId) : []);

  const runIds = [...doneRuns.values()].map((run) => run.id);
  const issueRows = runIds.length
    ? await db.matchResult.findMany({ where: { runId: { in: runIds }, counted: true, bucket: { in: ["mismatch", "missing_in_2b"] } } })
    : [];
  const resolutions = await findResolutions(
    periods,
    issueRows.filter((row) => row.bucket === "missing_in_2b"),
  );

  const rows: ReportRow[] = periods.map((period) => {
    const run = doneRuns.get(period.id);
    const totals = totalsOf(run);
    const mine = run ? issueRows.filter((row) => row.runId === run.id) : [];
    const resolved = mine.filter((row) => resolutions.has(row.id));
    const resolvedPaise = resolved.reduce((sum, row) => sum + toPaise(row.amountAtRisk), 0);
    const atRiskNowPaise = totals ? Math.max(0, totals.atRiskPaise - resolvedPaise) : 0;
    const waiting = new Set(
      mine.filter((row) => !resolutions.has(row.id)).map((row) => row.supplierGstin ?? `name:${(row.supplierName ?? "").toLowerCase()}`),
    ).size;
    const status = statusOfMonth(period, run, withFiles.has(period.id), atRiskNowPaise, totals?.counts.only_in_2b ?? 0);
    const resolvedIn = [...new Set(resolved.map((row) => resolutions.get(row.id)?.monthLabel ?? ""))].filter(Boolean);
    return {
      id: period.id,
      month: period.month,
      monthLabel: monthLabel(period.month),
      status,
      statusLabel: statusLabelOf(status, waiting, totals?.counts.only_in_2b ?? 0),
      hasResults: Boolean(run),
      matchedAt: run?.finishedAt?.toISOString() ?? null,
      bills: totals ? billsInBooks(totals) : 0,
      matched: totals?.counts.matched ?? 0,
      safeToClaim: rupees(totals?.safeToClaimPaise ?? 0),
      atRiskMatched: rupees(totals?.atRiskPaise ?? 0),
      atRiskNow: rupees(atRiskNowPaise),
      resolvedAmount: rupees(resolvedPaise),
      resolvedCount: resolved.length,
      resolvedIn,
    };
  });

  const checked = rows.filter((row) => row.hasResults);
  const sum = (pick: (row: ReportRow) => number) => rupees(checked.reduce((total, row) => total + Math.round(pick(row) * 100), 0));
  return {
    client: { id: client.id, name: client.name, gstin: client.gstin },
    summary: {
      monthsChecked: checked.length,
      range: rangeLabel(checked.map((row) => row.month)),
      safeToClaim: sum((row) => row.safeToClaim),
      wonBack: sum((row) => row.resolvedAmount),
      stillAtRisk: sum((row) => row.atRiskNow),
      atRiskMonths: checked.filter((row) => row.atRiskNow > 0).map((row) => row.monthLabel),
    },
    months: rows,
  };
};
