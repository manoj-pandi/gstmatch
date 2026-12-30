import { fileTypeFromBuffer } from "file-type";
import sharp from "sharp";
import { getDocumentProxy } from "unpdf";
import { z } from "zod";
import { aiReadingOn, env } from "../../config/env.js";
import { db } from "../../db.js";
import type { BillReading, Client, Period, Prisma, SourceFile } from "../../generated/prisma/client.js";
import { checkGstin } from "../../lib/gstin.js";
import { HttpError } from "../../lib/httpError.js";
import type { PublicUser } from "../auth/schema.js";
import { sendBillJob } from "../matching/queue.js";
import { monthLabel, paiseToDecimal, parseAmount, parseDate } from "../uploads/parsers/cells.js";
import { PHOTO_MESSAGE } from "../uploads/parsers/readFile.js";
import { assertEditable, cleanFileName, findOwnPeriod, getPeriodSummary, lockPeriod, refreshStatus, TX_OPTIONS } from "../uploads/service.js";
import { assessBill, paiseOf } from "./confidence.js";
import { BillReadError, readBillWithAi } from "./gemini.js";
import {
  BILL_FIELD_KEYS,
  BILL_FILE_HOURS,
  type BillField,
  type BillStatus,
  confirmSchema,
  FIELD_LABELS,
  MAX_BILLS,
  MAX_PDF_PAGES,
  MONEY_FIELDS,
  type ReadFields,
  type ReviewBill,
  type ReviewView,
} from "./schema.js";

// AI bill reading (Module 6), DEMO ONLY.
//   upload -> "reading" (a background job asks Gemini) -> "review" when any field
//   is Low, or saved straight away when all are High ("checked automatically")
//   -> a person confirms or removes it on the Review page.
// The bill file is kept only so Review can show it: deleted on confirm or
// remove, and within 24 hours in any case. Its contents are never logged.

type Tx = Prisma.TransactionClient;

const fileNotFound = () => new HttpError(404, "Bill not found.");
const isUuid = (id: string) => z.uuid().safeParse(id).success;

const IMAGE_TYPES: Record<string, string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" };

// ---------- upload ----------

// The real file type (magic bytes), page count and a quick decode, so a broken
// or disguised file is refused here and not by the AI later.
const checkBillFile = async (buffer: Buffer): Promise<{ mimeType: string; pages: number }> => {
  if (buffer.length === 0) throw new HttpError(400, "This file is empty.");
  const type = await fileTypeFromBuffer(buffer);
  if (type?.ext === "heic" || type?.ext === "heif") {
    throw new HttpError(415, "This is an HEIC photo (the iPhone format). Export it as JPG and try again.");
  }
  if (type?.ext === "pdf") {
    let pages: number;
    try {
      const pdf = await getDocumentProxy(new Uint8Array(buffer));
      pages = pdf.numPages;
      await pdf.cleanup();
    } catch (error) {
      const name = (error as { name?: string }).name ?? "";
      if (name === "PasswordException") throw new HttpError(415, "This PDF is password-protected. Save a copy without a password and upload that.");
      throw new HttpError(415, "This PDF couldn't be opened. It may be damaged.");
    }
    if (pages > MAX_PDF_PAGES) throw new HttpError(413, `This PDF has ${pages} pages. Upload bills of up to ${MAX_PDF_PAGES} pages.`);
    return { mimeType: "application/pdf", pages };
  }
  const mimeType = type ? IMAGE_TYPES[type.ext] : undefined;
  if (!mimeType) throw new HttpError(415, "Upload bills as PDF, JPG, PNG or WEBP.");
  try {
    const meta = await sharp(buffer, { limitInputPixels: 50_000_000 }).metadata();
    if (!meta.width || !meta.height) throw new Error("no size");
    if (meta.width < 200 || meta.height < 200) throw new HttpError(415, "This photo is too small to read. Upload a clearer one.");
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(415, "This image couldn't be opened. It may be damaged.");
  }
  return { mimeType, pages: 1 };
};

export const uploadBill = async (user: PublicUser, periodId: string, upload: { buffer: Buffer; originalname: string; size: number }) => {
  if (!aiReadingOn(env)) throw new HttpError(415, PHOTO_MESSAGE);
  const { period } = await findOwnPeriod(user.id, periodId);
  assertEditable(period);

  const owner = await db.user.findUnique({ where: { id: user.id } });
  if (!owner?.aiDemoAcknowledgedAt) {
    throw new HttpError(403, "AI reading is a demo. Confirm that you'll upload sample bills only, then try again.");
  }
  const count = await db.sourceFile.count({ where: { periodId: period.id, kind: "bill" } });
  if (count >= MAX_BILLS) throw new HttpError(409, `This month already has ${MAX_BILLS} bills to read with AI, the most allowed. Remove one to add another.`);

  const { mimeType, pages } = await checkBillFile(upload.buffer);

  const file = await db.$transaction(async (tx) => {
    await lockPeriod(tx, period.id);
    const created = await tx.sourceFile.create({
      data: { periodId: period.id, kind: "bill", status: "reading", originalName: cleanFileName(upload.originalname), size: upload.size, rowCount: 0 },
    });
    await tx.billReading.create({ data: { sourceFileId: created.id } });
    await tx.billFile.create({
      data: {
        sourceFileId: created.id,
        ownerId: user.id,
        mimeType,
        pages,
        data: new Uint8Array(upload.buffer),
        expiresAt: new Date(Date.now() + BILL_FILE_HOURS * 3_600_000),
      },
    });
    await refreshStatus(tx, period.id);
    return created;
  }, TX_OPTIONS);

  // if the queue is down, the bill stays "reading" and readStuckBills() sends it later
  await sendBillJob(file.id).catch(() => null);
  return getPeriodSummary(user.id, period.id);
};

export const acknowledgeAiDemo = async (userId: string) => {
  await db.user.update({ where: { id: userId }, data: { aiDemoAcknowledgedAt: new Date() } });
  return { acknowledged: true };
};

// ---------- the reading job ----------

const textOf = (fields: ReadFields, key: BillField) => fields[key].value;
const amountOf = (fields: ReadFields, key: BillField) => paiseToDecimal(paiseOf(fields[key]));

// The PurchaseBill row, like one Excel row (sourceRow 1: a bill is one row).
const purchaseRow = (period: Period, file: SourceFile, fields: ReadFields) => {
  const problems: { field: string; message: string }[] = [];
  const gstin = textOf(fields, "supplierGstin");
  const gstinCheck = gstin ? checkGstin(gstin) : null;
  if (gstinCheck && !gstinCheck.ok) problems.push({ field: "supplierGstin", message: gstinCheck.message });
  if (!textOf(fields, "invoiceNo")) problems.push({ field: "invoiceNo", message: "No invoice number." });
  const date = textOf(fields, "invoiceDate");
  if (date && date.slice(0, 7) !== period.month) problems.push({ field: "invoiceDate", message: `Dated outside ${monthLabel(period.month)}.` });
  return {
    periodId: period.id,
    sourceFileId: file.id,
    sourceRow: 1,
    supplierGstin: gstin,
    supplierName: textOf(fields, "supplierName"),
    invoiceNo: textOf(fields, "invoiceNo"),
    invoiceDate: date ? new Date(`${date}T00:00:00.000Z`) : null,
    taxableValue: fields.taxableValue.value ? amountOf(fields, "taxableValue") : null,
    igst: amountOf(fields, "igst"),
    cgst: amountOf(fields, "cgst"),
    sgst: amountOf(fields, "sgst"),
    cess: amountOf(fields, "cess"),
    total: fields.total.value ? amountOf(fields, "total") : null,
    problems,
  };
};

const markUnreadable = async (fileId: string, periodId: string, error: string) => {
  await db.$transaction(async (tx) => {
    await lockPeriod(tx, periodId);
    await tx.sourceFile.updateMany({ where: { id: fileId, status: "reading" }, data: { status: "unreadable" } });
    await tx.billReading.updateMany({ where: { sourceFileId: fileId }, data: { error: error.slice(0, 300) } });
    await refreshStatus(tx, periodId);
  }, TX_OPTIONS);
};

// One bill. Throws only to ask pg-boss for a retry (429, 5xx, bad JSON);
// after the last retry the bill is marked "couldn't read".
export const readBill = async (fileId: string, attempt: { retryCount: number; retryLimit: number }) => {
  const file = await db.sourceFile.findUnique({ where: { id: fileId } });
  if (!file || file.kind !== "bill" || file.status !== "reading") return;
  const period = await db.period.findUnique({ where: { id: file.periodId } });
  const client = period ? await db.client.findUnique({ where: { id: period.clientId } }) : null;
  if (!period || !client) return;

  const stored = await db.billFile.findUnique({ where: { sourceFileId: fileId } });
  if (!stored || stored.expiresAt <= new Date()) {
    await markUnreadable(fileId, period.id, "The bill file expired before it could be read. Upload it again.");
    return;
  }
  await db.billReading.updateMany({ where: { sourceFileId: fileId }, data: { attempts: { increment: 1 } } });

  let answer;
  try {
    answer = await readBillWithAi(Buffer.from(stored.data), stored.mimeType);
  } catch (error) {
    const known = error instanceof BillReadError ? error : new BillReadError("The AI couldn't read this bill.", true);
    if (known.retryable && attempt.retryCount < attempt.retryLimit) throw known;
    await markUnreadable(fileId, period.id, known.retryable ? "The AI couldn't read this bill after a few tries. Type the values in, or remove it." : known.message);
    return;
  }
  if (!answer.isBill) {
    await markUnreadable(fileId, period.id, "This doesn't look like a bill. Remove it, or type the values in.");
    return;
  }

  const { fields, needsReview } = assessBill(answer, { month: period.month, clientGstin: client.gstin });
  await saveReading(period, file, fields, needsReview);
};

const saveReading = async (period: Period, file: SourceFile, fields: ReadFields, needsReview: boolean) => {
  await db.$transaction(async (tx) => {
    await lockPeriod(tx, period.id);
    const fresh = await tx.sourceFile.findUnique({ where: { id: file.id } });
    if (!fresh || fresh.status !== "reading") return;
    if (needsReview) {
      await tx.sourceFile.update({ where: { id: file.id }, data: { status: "review" } });
    } else {
      // every field High: saved like an Excel row, still listed on Review
      await tx.purchaseBill.create({ data: purchaseRow(period, file, fields) });
      await tx.sourceFile.update({ where: { id: file.id }, data: { status: "saved", rowCount: 1 } });
    }
    await tx.billReading.update({
      where: { sourceFileId: file.id },
      data: { fields, autoChecked: !needsReview, readAt: new Date(), error: null },
    });
    await refreshStatus(tx, period.id);
  }, TX_OPTIONS);
};

// Bills uploaded while the queue was down (or lost in a restart) are sent again.
export const readStuckBills = async () => {
  const stuck = await db.sourceFile.findMany({ where: { kind: "bill", status: "reading" }, take: 100 });
  for (const file of stuck) await sendBillJob(file.id).catch(() => null);
  return stuck.length;
};

// ---------- cleanup ----------

export const cleanupBillFiles = async (now = new Date()) => {
  const { count } = await db.billFile.deleteMany({ where: { expiresAt: { lt: now } } });
  await readStuckBills();
  return count;
};

// ---------- Review ----------

const findOwnBill = async (ownerId: string, fileId: string) => {
  if (!isUuid(fileId)) throw fileNotFound();
  const file = await db.sourceFile.findUnique({ where: { id: fileId } });
  if (!file || file.kind !== "bill") throw fileNotFound();
  try {
    const { period, client } = await findOwnPeriod(ownerId, file.periodId);
    return { file, period, client };
  } catch {
    // someone else's bill looks exactly like a missing one
    throw fileNotFound();
  }
};

const STATUS_ORDER: Record<BillStatus, number> = { review: 0, unreadable: 1, reading: 2, saved: 3 };

const reviewBill = (file: SourceFile, reading: BillReading | undefined, stored: { mimeType: string; pages: number; expiresAt: Date } | undefined, now: Date): ReviewBill => ({
  id: file.id,
  name: file.originalName,
  status: file.status as BillStatus,
  autoChecked: reading?.autoChecked ?? false,
  confirmed: Boolean(reading?.confirmedAt),
  fields: (reading?.fields as ReadFields | null) ?? null,
  error: reading?.error ?? null,
  hasFile: Boolean(stored && stored.expiresAt > now),
  mimeType: stored?.mimeType ?? null,
  pages: stored?.pages ?? 1,
  fileExpiresAt: stored?.expiresAt.toISOString() ?? null,
  uploadedAt: file.uploadedAt.toISOString(),
});

const reviewOf = async (period: Period, client: Client): Promise<ReviewView> => {
  const files = await db.sourceFile.findMany({ where: { periodId: period.id, kind: "bill" }, orderBy: { uploadedAt: "asc" } });
  const ids = files.map((file) => file.id);
  const [readings, stored] = ids.length
    ? await Promise.all([
        db.billReading.findMany({ where: { sourceFileId: { in: ids } } }),
        db.billFile.findMany({ where: { sourceFileId: { in: ids } }, select: { sourceFileId: true, mimeType: true, pages: true, expiresAt: true } }),
      ])
    : [[], []];
  const readingOf = new Map(readings.map((row) => [row.sourceFileId, row]));
  const storedOf = new Map(stored.map((row) => [row.sourceFileId, row]));
  const now = new Date();
  const bills = files
    .map((file) => reviewBill(file, readingOf.get(file.id), storedOf.get(file.id), now))
    .sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status]);
  const count = (status: BillStatus) => bills.filter((bill) => bill.status === status).length;
  return {
    period: { id: period.id, month: period.month, monthLabel: monthLabel(period.month), status: period.status, client: { id: client.id, name: client.name, gstin: client.gstin } },
    bills,
    counts: { reading: count("reading"), review: count("review"), unreadable: count("unreadable"), saved: count("saved"), autoChecked: bills.filter((bill) => bill.autoChecked && !bill.confirmed).length },
  };
};

export const getReview = async (ownerId: string, periodId: string) => {
  const { period, client } = await findOwnPeriod(ownerId, periodId);
  return reviewOf(period, client);
};

export const getBillFile = async (ownerId: string, fileId: string) => {
  const { file } = await findOwnBill(ownerId, fileId);
  const stored = await db.billFile.findUnique({ where: { sourceFileId: file.id } });
  if (!stored || stored.expiresAt <= new Date()) throw new HttpError(404, "This bill's file has been deleted (files are kept for 24 hours at most).");
  return { data: Buffer.from(stored.data), mimeType: stored.mimeType };
};

// What a person typed, checked field by field. Wrong formats are refused with
// the field's name; an unusual but readable value is saved with a warning.
const cleanTyped = (typed: Partial<Record<BillField, string | null | undefined>>) => {
  const fields = {} as ReadFields;
  const errors: string[] = [];
  for (const key of BILL_FIELD_KEYS) {
    const raw = (typed[key] ?? "").trim();
    let value: string | null = raw === "" ? null : raw;
    if (value !== null && MONEY_FIELDS.includes(key)) {
      const amount = parseAmount(value);
      if (!amount?.ok || amount.paise < 0) errors.push(`${FIELD_LABELS[key]}: “${raw}” isn't an amount.`);
      else value = (amount.paise / 100).toFixed(2);
    } else if (value !== null && key === "invoiceDate") {
      const iso = parseDate(value);
      if (!iso) errors.push(`${FIELD_LABELS[key]}: write the date as DD/MM/YYYY.`);
      else value = iso;
    } else if (value !== null && key === "supplierGstin") {
      value = value.replace(/\s+/g, "").toUpperCase();
    }
    if (value === null && MONEY_FIELDS.includes(key) && key !== "taxableValue" && key !== "total") value = "0.00";
    fields[key] = { value, seen: null, confidence: "high", reason: null };
  }
  if (errors.length) throw new HttpError(400, errors.join(" "));
  return fields;
};

export const confirmBill = async (user: PublicUser, fileId: string, body: unknown) => {
  const parsed = confirmSchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, "Send every field of the bill.");
  const { file, period } = await findOwnBill(user.id, fileId);
  assertEditable(period);
  if (file.status === "reading") throw new HttpError(409, "This bill is still being read. Wait a moment.");
  const typed = cleanTyped(parsed.data.fields);

  await db.$transaction(async (tx: Tx) => {
    await lockPeriod(tx, period.id);
    const reading = await tx.billReading.findUnique({ where: { sourceFileId: file.id } });
    const read = (reading?.fields as ReadFields | null) ?? null;
    // the audit log: every value that differs from what the AI read (or from
    // nothing, for a bill the AI couldn't read)
    const changes = BILL_FIELD_KEYS.filter((key) => (read?.[key]?.value ?? null) !== typed[key].value);
    if (changes.length > 0) {
      await tx.billCorrection.createMany({
        data: changes.map((key) => ({
          periodId: period.id,
          sourceFileId: file.id,
          userId: user.id,
          field: key,
          aiValue: read?.[key]?.value ?? null,
          finalValue: typed[key].value,
        })),
      });
    }
    // keep what the AI read for the record, with the confirmed values on top
    const merged = Object.fromEntries(
      BILL_FIELD_KEYS.map((key) => [key, { ...(read?.[key] ?? { seen: null, reason: null }), value: typed[key].value, confidence: "high" as const }]),
    ) as ReadFields;
    await tx.purchaseBill.deleteMany({ where: { sourceFileId: file.id } });
    await tx.purchaseBill.create({ data: purchaseRow(period, file, typed) });
    await tx.sourceFile.update({ where: { id: file.id }, data: { status: "saved", rowCount: 1 } });
    await tx.billReading.update({ where: { sourceFileId: file.id }, data: { fields: merged, confirmedAt: new Date(), error: null } });
    // reviewed: the file isn't needed any more
    await tx.billFile.deleteMany({ where: { sourceFileId: file.id } });
    await refreshStatus(tx, period.id);
  }, TX_OPTIONS);

  return getReview(user.id, period.id);
};

export const rejectBill = async (user: PublicUser, fileId: string) => {
  const { file, period } = await findOwnBill(user.id, fileId);
  assertEditable(period);
  await db.$transaction(async (tx: Tx) => {
    await lockPeriod(tx, period.id);
    // the reading, the file and any saved row go with it; the audit log stays
    await tx.sourceFile.deleteMany({ where: { id: file.id } });
    await refreshStatus(tx, period.id);
  }, TX_OPTIONS);
  return getReview(user.id, period.id);
};

// "Review bills" in the sidebar: the picked client's latest month with bills
// to check, or else the latest month that has AI bills at all.
export const latestMonthToReview = async (ownerId: string, clientId: string) => {
  const periods = await db.period.findMany({ where: { clientId, client: { ownerId } }, orderBy: { month: "desc" }, take: 24 });
  let latestWithBills: Period | null = null;
  for (const period of periods) {
    const [waiting, bills] = await Promise.all([
      db.sourceFile.count({ where: { periodId: period.id, kind: "bill", status: { in: ["review", "unreadable", "reading"] } } }),
      db.sourceFile.count({ where: { periodId: period.id, kind: "bill" } }),
    ]);
    if (waiting > 0) return { periodId: period.id, month: period.month, monthLabel: monthLabel(period.month), waiting };
    if (bills > 0 && !latestWithBills) latestWithBills = period;
  }
  return latestWithBills ? { periodId: latestWithBills.id, month: latestWithBills.month, monthLabel: monthLabel(latestWithBills.month), waiting: 0 } : null;
};
