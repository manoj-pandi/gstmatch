import { z } from "zod";
import { aiReadingOn, env } from "../../config/env.js";
import { db } from "../../db.js";
import type { Client, Period, Prisma, SourceFile } from "../../generated/prisma/client.js";
import { HttpError } from "../../lib/httpError.js";
import type { PublicUser } from "../auth/schema.js";
import { MAX_BILLS } from "../bills/schema.js";
import { findOwnClient } from "../clients/service.js";
import { monthLabel, paiseToDecimal } from "./parsers/cells.js";
import {
  checkGstr2bBelongsTo,
  type Gstr2bDoc,
  type Gstr2bFile,
  type Gstr2bSummary,
  parseGstr2bExcel,
  parseGstr2bJson,
  summariseGstr2b,
  WRONG_GSTIN,
} from "./parsers/gstr2b.js";
import {
  type BillInput,
  buildBills,
  checkMapping,
  type Mapping,
  mappingByHeader,
  PURCHASE_FIELDS,
  stageRegister,
  suggestMapping,
} from "./parsers/purchaseRegister.js";
import { type GridRow, readUploadedFile } from "./parsers/readFile.js";
import { MAX_PURCHASE_FILES, type PeriodSummary, type PublicSourceFile, STAGING_HOURS } from "./schema.js";

// Everything here is scoped to the logged-in user: a period or file that
// belongs to someone else answers exactly like one that doesn't exist.

export type UploadedFile = { buffer: Buffer; originalname: string; size: number };

export type Tx = Prisma.TransactionClient;

const periodNotFound = () => new HttpError(404, "This month wasn't found.");
const fileNotFound = () => new HttpError(404, "File not found.");
const isUuid = (id: string) => z.uuid().safeParse(id).success;

// Big uploads mean many rows; a slow network shouldn't turn that into a timeout.
export const TX_OPTIONS = { maxWait: 10_000, timeout: 60_000 };
// rows per INSERT, well under Postgres's limit on query parameters
const CHUNK = 1_000;

export const chunks = <T>(items: T[]) => Array.from({ length: Math.ceil(items.length / CHUNK) }, (_, i) => items.slice(i * CHUNK, (i + 1) * CHUNK));
const toDate = (iso: string | null) => (iso ? new Date(`${iso}T00:00:00.000Z`) : null);
const money = (paise: number | null) => (paise === null ? null : paiseToDecimal(paise));

// Keep only a plain file name: no folders, no control characters.
export const cleanFileName = (name: string) =>
  (name.split(/[\\/]/).pop() ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim()
    .slice(0, 255) || "file";

export const toPublicFile = (file: SourceFile): PublicSourceFile => ({
  id: file.id,
  kind: file.kind,
  status: file.status,
  name: file.originalName,
  size: file.size,
  rowCount: file.rowCount,
  warningCount: file.warningCount,
  uploadedAt: file.uploadedAt.toISOString(),
});

// ---------- loading what the user owns ----------

export const findOwnPeriod = async (ownerId: string, periodId: string) => {
  if (!isUuid(periodId)) throw periodNotFound();
  const period = await db.period.findFirst({ where: { id: periodId, client: { ownerId } } });
  if (!period) throw periodNotFound();
  const client = await db.client.findFirst({ where: { id: period.clientId, ownerId } });
  if (!client) throw periodNotFound();
  return { period, client };
};

const findOwnFile = async (ownerId: string, fileId: string) => {
  if (!isUuid(fileId)) throw fileNotFound();
  const file = await db.sourceFile.findFirst({ where: { id: fileId, period: { client: { ownerId } } } });
  if (!file) throw fileNotFound();
  const owned = await findOwnPeriod(ownerId, file.periodId).catch(() => null);
  if (!owned) throw fileNotFound();
  return { file, ...owned };
};

// Files can change while the month is being collected, not while matching runs (Module 4).
export const assertEditable = (period: Period) => {
  if (period.status === "matching") {
    throw new HttpError(409, "Matching is running for this month. Wait for it to finish, then change the files.");
  }
};

// "ready" = a GSTR-2B, at least one saved purchase file or confirmed AI bill,
// and no AI bill still being read or waiting for review (Module 6).
// Called after every change to the files. If the month was already matched,
// those results no longer fit the files: they're marked stale (still shown,
// with a "run again" banner) and the month goes back to ready or draft.
export const refreshStatus = async (tx: Tx, periodId: string) => {
  const [gstr2b, purchases, pendingBills] = await Promise.all([
    tx.sourceFile.count({ where: { periodId, kind: "gstr2b" } }),
    tx.sourceFile.count({ where: { periodId, kind: { in: ["purchase", "bill"] }, status: "saved" } }),
    tx.sourceFile.count({ where: { periodId, kind: "bill", status: { in: ["reading", "review", "unreadable"] } } }),
  ]);
  await tx.matchRun.updateMany({ where: { periodId, status: "done", stale: false }, data: { stale: true } });
  await tx.period.updateMany({
    where: { id: periodId, status: { in: ["draft", "ready", "done", "failed"] } },
    data: { status: gstr2b > 0 && purchases > 0 && pendingBills === 0 ? "ready" : "draft" },
  });
};

// Only one upload changes a month at a time (two quick "Replace" clicks, say).
export const lockPeriod = (tx: Tx, periodId: string) => tx.$queryRaw`SELECT id FROM periods WHERE id = ${periodId}::uuid FOR UPDATE`;

// Purchase files whose columns were never confirmed are dropped after a day
// (their staged cells go with them).
const dropExpiredStaging = () =>
  db.sourceFile.deleteMany({
    where: { status: "staged", uploadedAt: { lt: new Date(Date.now() - STAGING_HOURS * 3_600_000) } },
  });

// ---------- periods ----------

export const openPeriod = async (ownerId: string, clientId: string, month: string) => {
  const client = await findOwnClient(ownerId, clientId);
  const existing = await db.period.findUnique({ where: { clientId_month: { clientId: client.id, month } } });
  if (existing) return { period: existing, created: false };
  try {
    return { period: await db.period.create({ data: { clientId: client.id, month } }), created: true };
  } catch (error) {
    // two tabs opened the same month at once: the other one created it
    if ((error as { code?: string }).code !== "P2002") throw error;
    const period = await db.period.findUnique({ where: { clientId_month: { clientId: client.id, month } } });
    if (!period) throw error;
    return { period, created: false };
  }
};

export const listPeriods = async (ownerId: string, clientId: string) => {
  const client = await findOwnClient(ownerId, clientId);
  const periods = await db.period.findMany({ where: { clientId: client.id }, orderBy: { month: "desc" }, take: 120 });
  return periods.map((period) => ({ id: period.id, month: period.month, monthLabel: monthLabel(period.month), status: period.status }));
};

const buildSummary = async (period: Period, client: Client, ownerId: string): Promise<PeriodSummary> => {
  const files = await db.sourceFile.findMany({ where: { periodId: period.id }, orderBy: { uploadedAt: "asc" } });
  const gstr2bFile = files.find((file) => file.kind === "gstr2b");
  const purchaseFiles = files.filter((file) => file.kind === "purchase");
  const billFiles = files.filter((file) => file.kind === "bill");
  const readings = billFiles.length > 0 ? await db.billReading.findMany({ where: { sourceFileId: { in: billFiles.map((file) => file.id) } } }) : [];
  const readingOf = new Map(readings.map((reading) => [reading.sourceFileId, reading]));
  const owner = await db.user.findUnique({ where: { id: ownerId } });
  const saved = purchaseFiles.filter((file) => file.status === "saved");
  const details = (gstr2bFile?.details ?? {}) as Partial<Gstr2bSummary>;
  const lastRun = await db.matchRun.findFirst({ where: { periodId: period.id }, orderBy: { createdAt: "desc" } });
  const hasResults = (await db.matchRun.count({ where: { periodId: period.id, status: "done" } })) > 0;

  return {
    id: period.id,
    month: period.month,
    monthLabel: monthLabel(period.month),
    status: period.status,
    client: { id: client.id, name: client.name, gstin: client.gstin },
    gstr2b: gstr2bFile
      ? {
          file: toPublicFile(gstr2bFile),
          invoices: details.invoices ?? gstr2bFile.rowCount,
          suppliers: details.suppliers ?? 0,
          totalItc: (details.totalItcPaise ?? 0) / 100,
          sections: details.sections ?? {},
          notUsed: details.notUsed ?? {},
          skipped: details.skipped ?? [],
        }
      : null,
    purchases: {
      files: purchaseFiles.map(toPublicFile),
      rows: saved.reduce((sum, file) => sum + file.rowCount, 0),
      warnings: saved.reduce((sum, file) => sum + file.warningCount, 0),
    },
    bills: {
      files: billFiles.map((file) => ({
        ...toPublicFile(file),
        autoChecked: readingOf.get(file.id)?.autoChecked ?? false,
        error: readingOf.get(file.id)?.error ?? null,
      })),
      pending: billFiles.filter((file) => file.status !== "saved").length,
      ai: { enabled: aiReadingOn(env), acknowledged: Boolean(owner?.aiDemoAcknowledgedAt), maxBills: MAX_BILLS },
    },
    // files are complete, so matching can start (or run again)
    ready: period.status === "ready" || period.status === "done" || period.status === "failed",
    match: lastRun
      ? {
          runId: lastRun.id,
          status: lastRun.status,
          stale: lastRun.stale,
          error: lastRun.error,
          finishedAt: lastRun.finishedAt?.toISOString() ?? null,
          hasResults,
        }
      : null,
  };
};

export const getPeriodSummary = async (ownerId: string, periodId: string) => {
  const { period, client } = await findOwnPeriod(ownerId, periodId);
  return buildSummary(period, client, ownerId);
};

// ---------- GSTR-2B ----------

const invoiceRow = (periodId: string, sourceFileId: string, doc: Gstr2bDoc) => ({
  periodId,
  sourceFileId,
  section: doc.section,
  supplierGstin: doc.supplierGstin,
  supplierName: doc.supplierName,
  documentNo: doc.documentNo,
  documentDate: toDate(doc.documentDate) as Date,
  documentType: doc.documentType,
  originalDocumentNo: doc.originalDocumentNo,
  originalDocumentDate: toDate(doc.originalDocumentDate),
  placeOfSupply: doc.placeOfSupply,
  reverseCharge: doc.reverseCharge,
  itcAvailable: doc.itcAvailable,
  itcReason: doc.itcReason,
  taxableValue: paiseToDecimal(doc.taxableValue),
  igst: paiseToDecimal(doc.igst),
  cgst: paiseToDecimal(doc.cgst),
  sgst: paiseToDecimal(doc.sgst),
  cess: paiseToDecimal(doc.cess),
  invoiceValue: money(doc.invoiceValue),
  supplierFiledOn: toDate(doc.supplierFiledOn),
  supplierPeriod: doc.supplierPeriod,
  sourceRow: doc.sourceRow,
});

// Reads the file, checks it's this client's for this month, and replaces any
// earlier GSTR-2B of the month in one transaction.
// A 2B for another GSTIN may belong to another of this user's clients: then the
// error names that client so the page can offer to open it. Only the user's own
// clients are looked up, so nothing about other accounts can leak.
const checkGstr2bOwner = async (userId: string, parsed: Gstr2bFile, client: Client, month: string) => {
  try {
    checkGstr2bBelongsTo(parsed, client, month);
  } catch (error) {
    if (!(error instanceof HttpError) || error.details?.code !== WRONG_GSTIN) throw error;
    const other = await db.client.findFirst({ where: { ownerId: userId, gstin: parsed.gstin }, select: { id: true, name: true } });
    if (!other) throw error;
    throw new HttpError(error.status, error.message, { ...error.details, otherClient: { id: other.id, name: other.name } });
  }
};

export const uploadGstr2b = async (user: PublicUser, periodId: string, upload: UploadedFile) => {
  const { period, client } = await findOwnPeriod(user.id, periodId);
  assertEditable(period);

  const read = await readUploadedFile(
    upload.buffer,
    { xlsx: true, json: true },
    "Upload the GSTR-2B as JSON or Excel, exactly as downloaded from the GST portal.",
  );
  const parsed = read.kind === "json" ? parseGstr2bJson(read.text) : read.kind === "xlsx" ? parseGstr2bExcel(read.sheets) : null;
  if (!parsed) throw new HttpError(415, "Upload the GSTR-2B as JSON or Excel, exactly as downloaded from the GST portal.");
  await checkGstr2bOwner(user.id, parsed, client, period.month);
  const summary = summariseGstr2b(parsed);

  await db.$transaction(async (tx) => {
    await lockPeriod(tx, period.id);
    // the old file's invoices go with it (cascade)
    await tx.sourceFile.deleteMany({ where: { periodId: period.id, kind: "gstr2b" } });
    const file = await tx.sourceFile.create({
      data: {
        periodId: period.id,
        kind: "gstr2b",
        status: "saved",
        originalName: cleanFileName(upload.originalname),
        size: upload.size,
        rowCount: parsed.docs.length,
        warningCount: parsed.skipped.length,
        details: summary,
      },
    });
    for (const part of chunks(parsed.docs)) {
      await tx.gstr2bInvoice.createMany({ data: part.map((doc) => invoiceRow(period.id, file.id, doc)) });
    }
    await refreshStatus(tx, period.id);
  }, TX_OPTIONS);

  return getPeriodSummary(user.id, period.id);
};

// ---------- purchase files ----------

type StagingView = {
  file: PublicSourceFile;
  headerRow: number;
  headers: string[];
  rowCount: number;
  mapping: Mapping;
  mappingSource: "saved" | "guessed";
  preview: GridRow[];
  fields: typeof PURCHASE_FIELDS;
};

const stagingView = (file: SourceFile, staged: { headerRow: number; headers: string[]; rows: GridRow[] }, client: Client): StagingView => {
  const suggestion = suggestMapping(staged.headers, client.purchaseMapping);
  return {
    file: toPublicFile(file),
    headerRow: staged.headerRow,
    headers: staged.headers,
    rowCount: staged.rows.length,
    mapping: suggestion.mapping,
    mappingSource: suggestion.source,
    preview: staged.rows.slice(0, 10),
    fields: PURCHASE_FIELDS,
  };
};

// Step 1: read the file, keep its cells for up to a day, and suggest columns.
export const uploadPurchaseFile = async (user: PublicUser, periodId: string, upload: UploadedFile) => {
  const { period, client } = await findOwnPeriod(user.id, periodId);
  assertEditable(period);
  await dropExpiredStaging();

  const count = await db.sourceFile.count({ where: { periodId: period.id, kind: "purchase" } });
  if (count >= MAX_PURCHASE_FILES) {
    throw new HttpError(409, `This month already has ${MAX_PURCHASE_FILES} purchase files. Remove one to add another.`);
  }

  const read = await readUploadedFile(upload.buffer, { xlsx: true, csv: true }, "Upload the purchase register as Excel (.xlsx) or CSV.");
  const staged = stageRegister(read, client.purchaseMapping);

  const file = await db.$transaction(async (tx) => {
    const created = await tx.sourceFile.create({
      data: {
        periodId: period.id,
        kind: "purchase",
        status: "staged",
        originalName: cleanFileName(upload.originalname),
        size: upload.size,
        rowCount: staged.rows.length,
      },
    });
    await tx.purchaseStaging.create({
      data: {
        ownerId: user.id,
        sourceFileId: created.id,
        headerRow: staged.headerRow,
        headers: staged.headers,
        rows: staged.rows,
        expiresAt: new Date(Date.now() + STAGING_HOURS * 3_600_000),
      },
    });
    return created;
  }, TX_OPTIONS);

  return stagingView(file, staged, client);
};

const loadStaging = async (ownerId: string, file: SourceFile) => {
  const staging = await db.purchaseStaging.findFirst({ where: { sourceFileId: file.id, ownerId } });
  if (!staging || staging.expiresAt.getTime() < Date.now()) {
    await db.sourceFile.deleteMany({ where: { id: file.id, status: "staged" } });
    throw new HttpError(410, "This upload has expired. Upload the file again.");
  }
  return { headerRow: staging.headerRow, headers: staging.headers as string[], rows: staging.rows as GridRow[] };
};

const findStagedFile = async (ownerId: string, fileId: string) => {
  const owned = await findOwnFile(ownerId, fileId);
  if (owned.file.kind !== "purchase") throw fileNotFound();
  if (owned.file.status !== "staged") throw new HttpError(409, "The rows from this file are already saved.");
  return owned;
};

// The column picker again, e.g. after a page reload.
export const getStagedPurchaseFile = async (ownerId: string, fileId: string) => {
  const { file, client } = await findStagedFile(ownerId, fileId);
  return stagingView(file, await loadStaging(ownerId, file), client);
};

const billRow = (periodId: string, sourceFileId: string, bill: BillInput) => ({
  periodId,
  sourceFileId,
  sourceRow: bill.sourceRow,
  supplierGstin: bill.supplierGstin,
  supplierName: bill.supplierName,
  invoiceNo: bill.invoiceNo,
  invoiceDate: toDate(bill.invoiceDate),
  taxableValue: money(bill.taxableValue),
  igst: paiseToDecimal(bill.igst),
  cgst: paiseToDecimal(bill.cgst),
  sgst: paiseToDecimal(bill.sgst),
  cess: paiseToDecimal(bill.cess),
  total: money(bill.total),
  problems: bill.problems,
});

// Step 2: with the confirmed columns, save the rows and forget the cells.
export const confirmPurchaseMapping = async (user: PublicUser, fileId: string, rawMapping: unknown) => {
  const { file, period, client } = await findStagedFile(user.id, fileId);
  assertEditable(period);
  const staged = await loadStaging(user.id, file);
  const mapping = checkMapping(rawMapping, staged.headers.length);
  const { bills, skipped } = buildBills(staged.rows, mapping, period.month);
  const withProblems = bills.filter((bill) => bill.problems.length > 0);

  const saved = await db.$transaction(async (tx) => {
    await lockPeriod(tx, period.id);
    for (const part of chunks(bills)) {
      await tx.purchaseBill.createMany({ data: part.map((bill) => billRow(period.id, file.id, bill)) });
    }
    const updated = await tx.sourceFile.update({
      where: { id: file.id },
      data: {
        status: "saved",
        rowCount: bills.length,
        warningCount: withProblems.length,
        mapping: Object.fromEntries(
          Object.entries(mapping)
            .filter(([, column]) => column !== null)
            .map(([field, column]) => [field, { column, header: staged.headers[column as number] }]),
        ),
      },
    });
    await tx.purchaseStaging.deleteMany({ where: { sourceFileId: file.id } });
    // suggested again next month
    await tx.client.update({ where: { id: client.id }, data: { purchaseMapping: mappingByHeader(mapping, staged.headers) } });
    await refreshStatus(tx, period.id);
    return updated;
  }, TX_OPTIONS);

  const problems = withProblems.flatMap((bill) => bill.problems.map((problem) => ({ row: bill.sourceRow, ...problem })));
  return {
    file: toPublicFile(saved),
    saved: bills.length,
    skipped,
    rowsWithProblems: withProblems.length,
    problemCount: problems.length,
    problems: problems.slice(0, 50),
    summary: await getPeriodSummary(user.id, period.id),
  };
};

// ---------- removing a file ----------

export const deleteSourceFile = async (ownerId: string, fileId: string) => {
  const { file, period } = await findOwnFile(ownerId, fileId);
  assertEditable(period);
  await db.$transaction(async (tx) => {
    await lockPeriod(tx, period.id);
    // its invoices or bills, and any staged cells, go with it (cascade)
    await tx.sourceFile.deleteMany({ where: { id: file.id } });
    await refreshStatus(tx, period.id);
  }, TX_OPTIONS);
  return getPeriodSummary(ownerId, period.id);
};
