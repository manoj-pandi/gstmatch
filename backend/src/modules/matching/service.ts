import { env } from "../../config/env.js";
import { db } from "../../db.js";
import type { Client, MatchRun, MatchResult, Period, Prisma } from "../../generated/prisma/client.js";
import { isDbUnavailable } from "../../lib/dbErrors.js";
import { HttpError } from "../../lib/httpError.js";
import { monthLabel, paiseToDecimal } from "../uploads/parsers/cells.js";
import type { Gstr2bSummary } from "../uploads/parsers/gstr2b.js";
import { chunks, findOwnPeriod, lockPeriod, TX_OPTIONS } from "../uploads/service.js";
import { ENGINE_VERSION, runEngine } from "./engine/match.js";
import type { BookBill, Bucket, Flag, MatchRow, PortalInvoice, Rule, Totals } from "./engine/types.js";
import { sendMatchJob } from "./queue.js";
import {
  type MatchStatusView,
  type MatchStep,
  type PublicResult,
  type PublicTotals,
  RESULTS_PAGE_SIZE,
  type StepKey,
} from "./schema.js";

// Matching runs in the background (queue.ts). Requests only start a run, read
// its progress and page through its results. Everything is scoped to the
// logged-in user through findOwnPeriod: other users' months answer 404.

// A run still queued or running after this long is given up on: the worker
// would have finished or failed it long before (two tries of at most 10 min).
const STUCK_AFTER_MS = 25 * 60_000;

type RunStep = "queued" | "reading" | "checking" | "matching" | "writing" | "done";
const STEP_ORDER: RunStep[] = ["queued", "reading", "checking", "matching", "writing", "done"];

// ---------- money and dates ----------

// A Prisma Decimal (or its string) to whole paise, without floats: "1234.5" -> 123450.
export const toPaise = (value: unknown): number => {
  if (value === null || value === undefined) return 0;
  const text = String(value).trim();
  const negative = text.startsWith("-");
  const [whole = "0", fraction = ""] = text.replace(/^[-+]/, "").split(".");
  const paise = Number(whole) * 100 + Number(`${fraction}00`.slice(0, 2));
  return negative ? -paise : paise;
};
const toPaiseOrNull = (value: unknown) => (value === null || value === undefined ? null : toPaise(value));
const isoDate = (value: Date | null) => (value ? value.toISOString().slice(0, 10) : null);
const toDate = (iso: string | null) => (iso ? new Date(`${iso}T00:00:00.000Z`) : null);
const rupees = (paise: number) => paise / 100;

// ---------- loading engine input ----------

const loadInput = async (period: Period) => {
  const invoices = await db.gstr2bInvoice.findMany({ where: { periodId: period.id } });
  // bills in upload order, then row order: decides which copy of a duplicate counts
  const files = await db.sourceFile.findMany({
    where: { periodId: period.id, kind: "purchase", status: "saved" },
    orderBy: { uploadedAt: "asc" },
  });
  const fileOrder = new Map(files.map((file, index) => [file.id, index]));
  const bills = await db.purchaseBill.findMany({ where: { periodId: period.id, sourceFileId: { in: files.map((file) => file.id) } } });

  const portal: PortalInvoice[] = invoices.map((row) => ({
    id: row.id,
    section: row.section,
    supplierGstin: row.supplierGstin,
    supplierName: row.supplierName,
    documentNo: row.documentNo,
    documentDate: isoDate(row.documentDate) ?? "",
    originalDocumentNo: row.originalDocumentNo,
    reverseCharge: row.reverseCharge,
    itcAvailable: row.itcAvailable,
    itcReason: row.itcReason,
    taxableValue: toPaise(row.taxableValue),
    igst: toPaise(row.igst),
    cgst: toPaise(row.cgst),
    sgst: toPaise(row.sgst),
    cess: toPaise(row.cess),
    invoiceValue: toPaiseOrNull(row.invoiceValue),
  }));
  const books: BookBill[] = bills.map((row) => ({
    id: row.id,
    order: (fileOrder.get(row.sourceFileId) ?? 0) * 1_000_000 + row.sourceRow,
    sourceFile: row.sourceFileId,
    sourceRow: row.sourceRow,
    supplierGstin: row.supplierGstin,
    supplierName: row.supplierName,
    invoiceNo: row.invoiceNo,
    invoiceDate: isoDate(row.invoiceDate),
    taxableValue: toPaiseOrNull(row.taxableValue),
    igst: toPaise(row.igst),
    cgst: toPaise(row.cgst),
    sgst: toPaise(row.sgst),
    cess: toPaise(row.cess),
    total: toPaiseOrNull(row.total),
  }));
  return { invoices: portal, bills: books };
};

const resultRow = (runId: string, periodId: string, row: MatchRow, sortOrder: number) => ({
  runId,
  periodId,
  sortOrder,
  bucket: row.bucket,
  ruleMatched: row.rule,
  confidence: row.confidence,
  purchaseBillId: row.billId,
  gstr2bInvoiceId: row.invoiceId,
  supplierGstin: row.supplierGstin,
  supplierName: row.supplierName,
  invoiceNo: row.invoiceNo,
  invoiceDate: toDate(row.invoiceDate),
  bookTax: row.bookTax === null ? null : paiseToDecimal(row.bookTax),
  portalTax: row.portalTax === null ? null : paiseToDecimal(row.portalTax),
  amountAtRisk: paiseToDecimal(row.amountAtRisk),
  counted: row.counted,
  flags: row.flags as unknown as Prisma.InputJsonValue,
  reasonText: row.reasonText,
  supplierMessage: row.supplierMessage,
});

// ---------- the worker ----------

// Only this text ever reaches the browser. The full error goes to the server log.
export const safeRunError = (error: unknown) => {
  if ((error as { forced?: boolean } | null)?.forced) return "This was a test failure (MATCH_FORCE_FAIL is on). Turn it off and try again.";
  if (isDbUnavailable(error)) return "We lost the connection to the database while matching. Please try again.";
  return "Something went wrong while matching these files. Please try again. If it keeps failing, upload the files again.";
};

const logError = (error: unknown) => {
  const text = error instanceof Error ? (error.stack ?? error.message) : String(error);
  return text.replace(/postgres(ql)?:\/\/\S+/gi, "[url]");
};

const setStep = (runId: string, step: RunStep) => db.matchRun.update({ where: { id: runId }, data: { step } });

// Runs one queued match. Called by the pg-boss worker; safe to call twice for
// the same run (a finished or failed run is left alone).
export const processRun = async (runId: string, { retryCount = 0, retryLimit = 1 } = {}) => {
  const run = await db.matchRun.findUnique({ where: { id: runId } });
  if (!run || run.status === "done" || run.status === "failed") return;
  const period = await db.period.findUnique({ where: { id: run.periodId } });
  const client = period ? await db.client.findUnique({ where: { id: period.clientId } }) : null;
  if (!period || !client) return;

  await db.matchRun.update({
    where: { id: runId },
    data: { status: "running", step: "reading", attempts: { increment: 1 }, startedAt: run.startedAt ?? new Date(), error: null },
  });

  try {
    const { invoices, bills } = await loadInput(period);
    await setStep(runId, "checking");
    // a switch for trying the "failed" screen locally; never in production
    if (process.env.MATCH_FORCE_FAIL === "1" && env.NODE_ENV !== "production") {
      throw Object.assign(new Error("Forced failure (MATCH_FORCE_FAIL=1)"), { forced: true });
    }
    await setStep(runId, "matching");
    const result = runEngine({ month: period.month, client: { name: client.name, gstin: client.gstin }, bills, invoices });
    await setStep(runId, "writing");

    await db.$transaction(async (tx) => {
      await lockPeriod(tx, period.id);
      const current = await tx.matchRun.findUnique({ where: { id: runId } });
      if (current?.status !== "running") return;
      // keep only this run: older runs and their results go (cascade)
      const others = await tx.matchRun.findMany({ where: { periodId: period.id } });
      const otherIds = others.map((other) => other.id).filter((id) => id !== runId);
      if (otherIds.length) await tx.matchRun.deleteMany({ where: { id: { in: otherIds } } });
      const rows = result.rows.map((row, index) => resultRow(runId, period.id, row, index));
      for (const part of chunks(rows)) await tx.matchResult.createMany({ data: part });
      await tx.matchRun.update({
        where: { id: runId },
        data: {
          status: "done",
          step: "done",
          finishedAt: new Date(),
          totals: result.totals as unknown as Prisma.InputJsonValue,
          counts: result.totals.counts,
        },
      });
      await tx.period.updateMany({ where: { id: period.id, status: "matching" }, data: { status: "done" } });
    }, TX_OPTIONS);
    console.log(`[matching] run ${runId} done: ${JSON.stringify(result.totals.counts)}`);
  } catch (error) {
    const willRetry = retryCount < retryLimit;
    console.error(`[matching] run ${runId} failed (try ${retryCount + 1} of ${retryLimit + 1}${willRetry ? ", will retry" : ""}): ${logError(error)}`);
    if (willRetry) {
      await db.matchRun.update({ where: { id: runId }, data: { status: "queued", step: "queued" } }).catch(() => {});
      // pg-boss runs the job again after a short delay
      throw error;
    }
    await failRun(runId, period.id, safeRunError(error)).catch((cause) => console.error(`[matching] couldn't save the failure: ${logError(cause)}`));
  }
};

const failRun = async (runId: string, periodId: string, message: string) => {
  await db.matchRun.updateMany({ where: { id: runId, status: { in: ["queued", "running"] } }, data: { status: "failed", finishedAt: new Date(), error: message } });
  await db.period.updateMany({ where: { id: periodId, status: "matching" }, data: { status: "failed" } });
};

// A run left queued or running far too long (the server died twice, say) is
// marked failed, so the month never stays stuck on "Matching".
const sweepStuck = async (periodId: string) => {
  const stuck = await db.matchRun.findMany({
    where: { periodId, status: { in: ["queued", "running"] }, createdAt: { lt: new Date(Date.now() - STUCK_AFTER_MS) } },
  });
  for (const run of stuck) await failRun(run.id, periodId, "Matching took too long and was stopped. Please try again.");
};

// ---------- start ----------

export const startMatch = async (ownerId: string, periodId: string) => {
  const { period } = await findOwnPeriod(ownerId, periodId);
  await sweepStuck(period.id);

  const started = await db.$transaction(async (tx) => {
    await lockPeriod(tx, period.id);
    const fresh = await tx.period.findUnique({ where: { id: period.id } });
    if (!fresh) throw new HttpError(404, "This month wasn't found.");
    if (fresh.status === "matching") {
      const active = await tx.matchRun.findFirst({ where: { periodId: period.id, status: { in: ["queued", "running"] } } });
      // already going: hand back the same run
      if (active) return { run: active, created: false, previousStatus: fresh.status };
    }
    if (fresh.status === "draft") {
      throw new HttpError(409, "Upload a GSTR-2B and save at least one purchase file before matching.");
    }
    const run = await tx.matchRun.create({ data: { periodId: period.id, engineVersion: ENGINE_VERSION } });
    await tx.period.update({ where: { id: period.id }, data: { status: "matching" } });
    return { run, created: true, previousStatus: fresh.status === "matching" ? "ready" : fresh.status };
  }, TX_OPTIONS);

  if (started.created) {
    try {
      const jobId = await sendMatchJob(period.id, started.run.id);
      // the queue already holds a job for this month
      if (!jobId) throw new HttpError(409, "Matching is already running for this month.");
    } catch (error) {
      // undo, so the month isn't stuck on "Matching" with no job behind it
      await db.matchRun.deleteMany({ where: { id: started.run.id } }).catch(() => {});
      await db.period
        .updateMany({ where: { id: period.id, status: "matching" }, data: { status: started.previousStatus } })
        .catch(() => {});
      throw error;
    }
  }
  return { created: started.created, status: await getMatchStatus(ownerId, periodId) };
};

// ---------- status ----------

const publicTotals = (totals: Totals): PublicTotals => ({
  counts: totals.counts,
  duplicates: totals.duplicates,
  billsCompared: totals.billsCompared,
  invoicesCompared: totals.invoicesCompared,
  safeToClaim: rupees(totals.safeToClaimPaise),
  atRisk: rupees(totals.atRiskPaise),
  itcNotAvailable: rupees(totals.itcNotAvailablePaise),
  suppliersToContact: totals.suppliersToContact,
  notUsed: totals.notUsed,
});

const plural = (count: number, one: string, many = `${one}s`) => `${count.toLocaleString("en-IN")} ${count === 1 ? one : many}`;

type Facts = { invoices: number; suppliers: number; bills: number; files: number; warnings: number };

const loadFacts = async (periodId: string): Promise<Facts> => {
  const files = await db.sourceFile.findMany({ where: { periodId } });
  const gstr2b = files.find((file) => file.kind === "gstr2b");
  const saved = files.filter((file) => file.kind === "purchase" && file.status === "saved");
  const details = (gstr2b?.details ?? {}) as Partial<Gstr2bSummary>;
  return {
    invoices: details.invoices ?? gstr2b?.rowCount ?? 0,
    suppliers: details.suppliers ?? 0,
    bills: saved.reduce((sum, file) => sum + file.rowCount, 0),
    files: saved.length,
    warnings: saved.reduce((sum, file) => sum + file.warningCount, 0),
  };
};

const buildSteps = (run: MatchRun | null, facts: Facts, totals: Totals | null): MatchStep[] => {
  const reached = run ? STEP_ORDER.indexOf(run.step as RunStep) : -1;
  const failed = run?.status === "failed";
  const stateOf = (step: RunStep): MatchStep["state"] => {
    if (!run) return "waiting";
    const index = STEP_ORDER.indexOf(step);
    if (run.status === "done") return "done";
    if (index < reached) return "done";
    if (index === reached) return failed ? "failed" : "active";
    return "waiting";
  };
  const issues = totals ? totals.counts.mismatch + totals.counts.missing_in_2b : 0;
  const def: { key: StepKey; step: RunStep | null; title: string; detail: string }[] = [
    { key: "reading", step: "reading", title: "Reading GSTR-2B", detail: `${plural(facts.invoices, "invoice")} from ${plural(facts.suppliers, "supplier")}` },
    { key: "ai", step: null, title: "Reading bills with AI", detail: "Comes in a later update. Excel and CSV rows are used as they are." },
    {
      key: "checking",
      step: "checking",
      title: "Checking columns and GSTINs",
      detail: `${plural(facts.bills, "bill")} from ${plural(facts.files, "file")}${facts.warnings ? ` · ${plural(facts.warnings, "row")} with warnings` : ""}`,
    },
    {
      key: "matching",
      step: "matching",
      title: "Matching bills to GSTR-2B",
      detail: totals && run?.status === "done" ? `${plural(totals.billsCompared, "bill")} compared` : "Exact, written-differently and same-business checks",
    },
    {
      key: "writing",
      step: "writing",
      title: "Writing plain-language reasons",
      detail:
        totals && run?.status === "done"
          ? `${plural(issues, "issue")} explained · ${plural(totals.suppliersToContact, "supplier")} to contact`
          : "A reason for every bill, and messages for suppliers",
    },
    { key: "done", step: "done", title: "Matching complete", detail: run?.status === "done" ? "The report is ready" : "The report opens here when it’s done" },
  ];
  return def.map(({ key, step, title, detail }) => ({ key, title, detail, state: step ? stateOf(step) : "skipped" }));
};

const buildActivity = (run: MatchRun | null, facts: Facts, totals: Totals | null) => {
  if (!run) return [];
  const lines: { at: string; message: string }[] = [{ at: run.createdAt.toISOString(), message: "Matching queued" }];
  const reached = STEP_ORDER.indexOf(run.step as RunStep);
  const started = (run.startedAt ?? run.createdAt).toISOString();
  if (reached >= STEP_ORDER.indexOf("checking") || run.status === "done") lines.push({ at: started, message: `GSTR-2B read · ${plural(facts.invoices, "invoice")}` });
  if (reached >= STEP_ORDER.indexOf("matching") || run.status === "done") lines.push({ at: started, message: `${plural(facts.bills, "bill")} checked` });
  if (run.status === "done" && totals) {
    const at = (run.finishedAt ?? run.createdAt).toISOString();
    const { matched, mismatch, missing_in_2b: missing, only_in_2b: only } = totals.counts;
    lines.push({ at, message: `${matched} matched · ${mismatch} mismatch · ${missing} missing in 2B · ${only} only in 2B` });
    if (totals.duplicates) lines.push({ at, message: `${plural(totals.duplicates, "duplicate bill")} counted once` });
    lines.push({ at, message: "Report ready" });
  }
  if (run.status === "failed") lines.push({ at: (run.finishedAt ?? run.createdAt).toISOString(), message: "Stopped" });
  if (run.attempts > 1 && run.status !== "failed") lines.push({ at: started, message: "Trying again after a problem" });
  // newest first, like the design's live activity panel
  return lines.reverse();
};

const totalsOf = (run: MatchRun | undefined) => (run?.totals ? (run.totals as unknown as Totals) : null);

const statusView = async (period: Period, client: Client): Promise<MatchStatusView> => {
  const runs = await db.matchRun.findMany({ where: { periodId: period.id }, orderBy: { createdAt: "desc" }, take: 5 });
  const run = runs[0] ?? null;
  const lastDone = runs.find((candidate) => candidate.status === "done");
  const facts = await loadFacts(period.id);
  const runTotals = run?.status === "done" ? totalsOf(run) : null;
  return {
    period: {
      id: period.id,
      month: period.month,
      monthLabel: monthLabel(period.month),
      status: period.status,
      client: { id: client.id, name: client.name, gstin: client.gstin },
    },
    run: run && {
      id: run.id,
      status: run.status,
      step: run.step,
      stale: run.stale,
      error: run.error,
      attempts: run.attempts,
      createdAt: run.createdAt.toISOString(),
      startedAt: run.startedAt?.toISOString() ?? null,
      finishedAt: run.finishedAt?.toISOString() ?? null,
    },
    steps: buildSteps(run, facts, runTotals),
    totals: lastDone ? publicTotals(totalsOf(lastDone) as Totals) : null,
    hasResults: Boolean(lastDone),
    activity: buildActivity(run, facts, runTotals),
  };
};

export const getMatchStatus = async (ownerId: string, periodId: string) => {
  const { period: found } = await findOwnPeriod(ownerId, periodId);
  await sweepStuck(found.id);
  // read again: the sweep may have changed the status
  const { period, client } = await findOwnPeriod(ownerId, periodId);
  return statusView(period, client);
};

// ---------- results ----------

const toPublicResult = (row: MatchResult): PublicResult => ({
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
});

export const listResults = async (ownerId: string, periodId: string, query: { bucket?: Bucket; q?: string; page: number }) => {
  const { period } = await findOwnPeriod(ownerId, periodId);
  const run = await db.matchRun.findFirst({ where: { periodId: period.id, status: "done" }, orderBy: { createdAt: "desc" } });
  if (!run) throw new HttpError(409, "Matching hasn’t finished for this month yet.");

  const where = {
    runId: run.id,
    ...(query.bucket && { bucket: query.bucket }),
    ...(query.q && {
      OR: [
        { supplierName: { contains: query.q, mode: "insensitive" as const } },
        { invoiceNo: { contains: query.q, mode: "insensitive" as const } },
        { supplierGstin: { contains: query.q.replace(/\s+/g, "").toUpperCase() } },
      ],
    }),
  };
  const total = await db.matchResult.count({ where });
  const rows = await db.matchResult.findMany({
    where,
    orderBy: { sortOrder: "asc" },
    skip: (query.page - 1) * RESULTS_PAGE_SIZE,
    take: RESULTS_PAGE_SIZE,
  });
  return {
    runId: run.id,
    stale: run.stale,
    finishedAt: run.finishedAt?.toISOString() ?? null,
    totals: publicTotals(totalsOf(run) as Totals),
    page: query.page,
    pageSize: RESULTS_PAGE_SIZE,
    total,
    pages: Math.max(1, Math.ceil(total / RESULTS_PAGE_SIZE)),
    results: rows.map(toPublicResult),
  };
};
