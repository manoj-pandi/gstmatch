import { checkGstin, normaliseGstin } from "../../../lib/gstin.js";
import { HttpError } from "../../../lib/httpError.js";
import {
  type Cell,
  cellText,
  formatPaise,
  headerKey,
  isEmptyCell,
  monthLabel,
  monthOfDate,
  parseAmount,
  parseDate,
} from "./cells.js";
import { type GridRow, MAX_ROWS, type ReadFile, type Sheet, tooManyRows } from "./readFile.js";

// The purchase register: the bills in the client's own books, exported from
// Tally or any accounting software as Excel or CSV. Every export names its
// columns differently, so reading it takes two steps:
//   1. stage: find the header row, keep the cells, suggest which column is which
//   2. build: with the columns the user confirmed, turn each row into a bill.
// Problems in a row are warnings: the row is kept and the problem is listed.

export const PURCHASE_FIELDS = [
  { key: "supplierGstin", label: "Supplier GSTIN", required: true },
  { key: "supplierName", label: "Supplier name", required: false },
  { key: "invoiceNo", label: "Invoice number", required: true },
  { key: "invoiceDate", label: "Invoice date", required: true },
  { key: "taxableValue", label: "Taxable value", required: true },
  { key: "igst", label: "IGST", required: false },
  { key: "cgst", label: "CGST", required: false },
  { key: "sgst", label: "SGST / UTGST", required: false },
  { key: "cess", label: "Cess", required: false },
  { key: "total", label: "Invoice total", required: false },
] as const;

export type PurchaseField = (typeof PURCHASE_FIELDS)[number]["key"];
// field -> column index (0 = first column), or null when the file doesn't have it
export type Mapping = Record<PurchaseField, number | null>;

const FIELD_KEYS = PURCHASE_FIELDS.map((field) => field.key);
const labelOf = (key: PurchaseField) => PURCHASE_FIELDS.find((field) => field.key === key)?.label ?? key;

// Header names seen in real exports, compared with headerKey() (lowercase, letters and digits only).
const SYNONYMS: Record<PurchaseField, string[]> = {
  supplierGstin: ["gstin", "gstinuin", "suppliergstin", "partygstin", "partygstinuin", "suppliergstinuin", "vendorgstin", "gstno", "gstnumber", "gstinno", "gstinofsupplier", "ctin"],
  supplierName: ["suppliername", "partyname", "supplier", "party", "vendor", "vendorname", "nameofsupplier", "tradename", "particulars", "ledgername", "partyaccountname", "accountname", "name"],
  invoiceNo: ["invoiceno", "invoicenumber", "billno", "billnumber", "invno", "supplierinvoiceno", "supplierinvoicenumber", "partyinvoiceno", "refno", "referenceno", "documentno", "docno", "invoice", "bill"],
  invoiceDate: ["invoicedate", "billdate", "invdate", "supplierinvoicedate", "partyinvoicedate", "documentdate", "docdate", "date", "voucherdate"],
  taxableValue: ["taxablevalue", "taxableamount", "taxable", "taxableamt", "assessablevalue", "assessableamount", "basicamount", "basicvalue", "netvalue", "value"],
  igst: ["igst", "igstamount", "igstamt", "integratedtax", "integratedtaxamount"],
  cgst: ["cgst", "cgstamount", "cgstamt", "centraltax", "centraltaxamount"],
  sgst: ["sgst", "sgstamount", "sgstamt", "sgstutgst", "utgst", "stateuttax", "statetax", "sgstutgstamount"],
  cess: ["cess", "cessamount", "cessamt"],
  total: ["total", "invoicevalue", "invoiceamount", "invoicetotal", "billamount", "billvalue", "totalamount", "grandtotal", "netamount", "grossamount", "totalvalue", "amount"],
};

// How sure we are that a header means a field: an exact known name beats a
// header that only contains one ("Taxable Value (Rs.)" contains "taxablevalue").
const score = (header: string, field: PurchaseField) => {
  const key = headerKey(header);
  if (!key) return 0;
  const keys = [key, key.replace(/(rs|inr)$/, "")];
  let best = 0;
  SYNONYMS[field].forEach((synonym, index) => {
    if (keys.includes(synonym)) best = Math.max(best, 100 - index);
    else if (synonym.length >= 4 && keys.some((k) => k.includes(synonym))) best = Math.max(best, 50 + synonym.length);
  });
  return best;
};

// Each field gets at most one column and each column at most one field, best
// scores first.
export const guessMapping = (headers: string[], taken: Partial<Mapping> = {}): Mapping => {
  const mapping = Object.fromEntries(FIELD_KEYS.map((key) => [key, taken[key] ?? null])) as Mapping;
  const used = new Set(Object.values(mapping).filter((value): value is number => value !== null));
  const candidates: { field: PurchaseField; column: number; score: number }[] = [];
  headers.forEach((header, column) => {
    for (const field of FIELD_KEYS) {
      const s = score(header, field);
      if (s > 0) candidates.push({ field, column, score: s });
    }
  });
  candidates.sort((a, b) => b.score - a.score);
  for (const { field, column } of candidates) {
    if (mapping[field] !== null || used.has(column)) continue;
    mapping[field] = column;
    used.add(column);
  }
  return mapping;
};

// Last month's confirmed columns ({ field: header text }) win when the same
// headers are in this file; the rest is guessed.
export const suggestMapping = (headers: string[], saved: unknown): { mapping: Mapping; source: "saved" | "guessed" } => {
  const savedHeaders = saved && typeof saved === "object" ? (saved as Record<string, unknown>) : {};
  const taken: Partial<Mapping> = {};
  let found = 0;
  let wanted = 0;
  for (const field of FIELD_KEYS) {
    const header = savedHeaders[field];
    if (typeof header !== "string") continue;
    wanted++;
    const column = headers.findIndex((h) => headerKey(h) === headerKey(header));
    if (column !== -1 && !Object.values(taken).includes(column)) {
      taken[field] = column;
      found++;
    }
  }
  return { mapping: guessMapping(headers, taken), source: wanted > 0 && found === wanted ? "saved" : "guessed" };
};

// ---------- step 1: stage ----------

export type StagedRegister = { headerRow: number; headers: string[]; rows: GridRow[] };

// Header names the user confirmed last month for this client, as headerKey()s.
const savedKeys = (saved: unknown) =>
  new Set(
    Object.values(saved && typeof saved === "object" ? saved : {})
      .filter((header): header is string => typeof header === "string")
      .map(headerKey),
  );

// The header row is the one, near the top, that names the most of our fields
// (or of the columns the user picked last month).
const findHeader = (rows: GridRow[], known: Set<string>) => {
  let best = { index: -1, hits: 0 };
  rows.slice(0, 15).forEach(({ cells }, index) => {
    const text = cells.filter((cell): cell is string => typeof cell === "string");
    const guessed = FIELD_KEYS.filter((field) => text.some((cell) => score(cell, field) > 0)).length;
    const remembered = text.filter((cell) => known.has(headerKey(cell))).length;
    const hits = Math.max(guessed, remembered);
    if (hits > best.hits) best = { index, hits };
  });
  return best;
};

export const stageRegister = (file: ReadFile, savedMapping?: unknown): StagedRegister => {
  if (file.kind === "json") throw new HttpError(415, "Upload the purchase register as Excel (.xlsx) or CSV.");
  const sheets: Sheet[] = file.kind === "csv" ? [{ name: "CSV", rows: file.rows }] : file.sheets;

  // the sheet whose header row names the most fields (usually the first)
  const known = savedKeys(savedMapping);
  let pick: { rows: GridRow[]; index: number; hits: number } | null = null;
  for (const sheet of sheets) {
    const header = findHeader(sheet.rows, known);
    if (header.index !== -1 && (!pick || header.hits > pick.hits)) pick = { rows: sheet.rows, ...header };
  }
  if (!pick || pick.hits < 3) {
    throw new HttpError(
      400,
      "We couldn't find the column headings. Make sure a row near the top names the columns, like GSTIN, Invoice No, Date and Taxable Value.",
    );
  }

  const headerCells = pick.rows[pick.index].cells;
  const headers = headerCells.map((cell) => cellText(cell));
  const headerKeys = headers.map(headerKey).join("|");
  const rows = pick.rows
    .slice(pick.index + 1)
    // printed exports repeat the header on every page
    .filter(({ cells }) => cells.some((cell) => !isEmptyCell(cell)) && cells.map((c) => headerKey(cellText(c))).join("|") !== headerKeys);
  if (rows.length > MAX_ROWS) throw tooManyRows();
  if (rows.length === 0) throw new HttpError(400, "This file has column headings but no rows under them.");

  // headers can be blank or repeated; give them a readable name so the
  // column picker can still tell them apart
  const named = headers.map((header, index) => header || `Column ${index + 1}`);
  return { headerRow: pick.rows[pick.index].row, headers: named, rows };
};

// ---------- the mapping the user confirms ----------

export const checkMapping = (input: unknown, columnCount: number): Mapping => {
  if (!input || typeof input !== "object") throw new HttpError(400, "Pick which column is which.");
  const raw = input as Record<string, unknown>;
  const mapping = {} as Mapping;
  for (const field of PURCHASE_FIELDS) {
    const value = raw[field.key];
    if (value === null || value === undefined || value === "") {
      if (field.required) throw new HttpError(400, `Pick the column for ${field.label}.`);
      mapping[field.key] = null;
      continue;
    }
    if (!Number.isInteger(value) || (value as number) < 0 || (value as number) >= columnCount) {
      throw new HttpError(400, `The column picked for ${field.label} isn't in this file.`);
    }
    mapping[field.key] = value as number;
  }
  const seen = new Map<number, PurchaseField>();
  for (const field of FIELD_KEYS) {
    const column = mapping[field];
    if (column === null) continue;
    const other = seen.get(column);
    if (other) throw new HttpError(400, `One column can't be both ${labelOf(other)} and ${labelOf(field)}.`);
    seen.set(column, field);
  }
  return mapping;
};

// ---------- step 2: build the bills ----------

export type RowProblem = { field: PurchaseField | "row"; message: string };

export type BillInput = {
  sourceRow: number;
  supplierGstin: string | null;
  supplierName: string | null;
  invoiceNo: string | null;
  invoiceDate: string | null;
  // paise
  taxableValue: number | null;
  igst: number;
  cgst: number;
  sgst: number;
  cess: number;
  total: number | null;
  problems: RowProblem[];
};

const showDate = (iso: string) => iso.split("-").reverse().join("/");

export const buildBills = (rows: GridRow[], mapping: Mapping, month: string) => {
  const bills: BillInput[] = [];
  let skipped = 0;
  // supplier GSTIN + invoice number -> first row, to spot the same bill twice
  const seen = new Map<string, number>();

  for (const { row, cells } of rows) {
    const get = (field: PurchaseField): Cell => {
      const column = mapping[field];
      return column === null ? null : (cells[column] ?? null);
    };
    const mapped = FIELD_KEYS.map(get);
    const gstinText = normaliseGstin(cellText(get("supplierGstin")));
    const invoiceNo = cellText(get("invoiceNo")).slice(0, 50) || null;
    const dateCell = get("invoiceDate");

    // nothing we use is filled in (e.g. only a serial number), or a totals line
    if (mapped.every(isEmptyCell)) {
      skipped++;
      continue;
    }
    // (the label can sit in any column, even the GSTIN one)
    if (!invoiceNo && isEmptyCell(dateCell) && cells.some((cell) => /\btotal\b/i.test(cellText(cell)))) {
      skipped++;
      continue;
    }

    const problems: RowProblem[] = [];
    const amount = (field: PurchaseField) => {
      const cell = get(field);
      const result = parseAmount(cell);
      if (result === null) return null;
      if (!result.ok) {
        problems.push({ field, message: `Can't read the ${labelOf(field)} “${cellText(cell).slice(0, 30)}”.` });
        return null;
      }
      return result.paise;
    };

    let supplierGstin: string | null = gstinText.slice(0, 30) || null;
    if (!gstinText) {
      problems.push({ field: "supplierGstin", message: "No supplier GSTIN." });
    } else {
      const check = checkGstin(gstinText);
      if (check.ok) supplierGstin = check.gstin;
      else problems.push({ field: "supplierGstin", message: `Supplier GSTIN ${gstinText.slice(0, 20)}: ${check.message}` });
    }

    if (!invoiceNo) problems.push({ field: "invoiceNo", message: "No invoice number." });

    const invoiceDate = parseDate(dateCell);
    if (isEmptyCell(dateCell)) problems.push({ field: "invoiceDate", message: "No invoice date." });
    else if (!invoiceDate) problems.push({ field: "invoiceDate", message: `Can't read the date “${cellText(dateCell).slice(0, 30)}”. Use dd/mm/yyyy.` });
    else if (monthOfDate(invoiceDate) !== month) {
      problems.push({ field: "invoiceDate", message: `Dated ${showDate(invoiceDate)}, which is outside ${monthLabel(month)}.` });
    }

    const taxableValue = amount("taxableValue");
    if (taxableValue === null && !problems.some((p) => p.field === "taxableValue")) {
      problems.push({ field: "taxableValue", message: "No taxable value." });
    }
    const igst = amount("igst") ?? 0;
    const cgst = amount("cgst") ?? 0;
    const sgst = amount("sgst") ?? 0;
    const cess = amount("cess") ?? 0;
    const total = amount("total");

    if (igst !== 0 && (cgst !== 0 || sgst !== 0)) {
      problems.push({ field: "igst", message: "Has both IGST and CGST/SGST. A bill has one or the other." });
    }
    if (cgst !== sgst) {
      problems.push({ field: "cgst", message: `CGST (${formatPaise(cgst)}) and SGST (${formatPaise(sgst)}) should be equal.` });
    }
    if (total !== null && taxableValue !== null) {
      const expected = taxableValue + igst + cgst + sgst + cess;
      // invoices round to the rupee, so up to ₹1 apart is fine
      if (Math.abs(total - expected) > 100) {
        problems.push({
          field: "total",
          message: `Taxable value + tax is ${formatPaise(expected)}, but the total is ${formatPaise(total)}.`,
        });
      }
    }

    if (supplierGstin && invoiceNo) {
      const key = `${supplierGstin}|${invoiceNo.toUpperCase()}`;
      const first = seen.get(key);
      if (first !== undefined) problems.push({ field: "row", message: `Same supplier and invoice number as row ${first}.` });
      else seen.set(key, row);
    }

    bills.push({
      sourceRow: row,
      supplierGstin,
      supplierName: cellText(get("supplierName")).slice(0, 200) || null,
      invoiceNo,
      invoiceDate,
      taxableValue,
      igst,
      cgst,
      sgst,
      cess,
      total,
      problems,
    });
  }
  return { bills, skipped };
};

// { field: header text }, remembered on the client for next month
export const mappingByHeader = (mapping: Mapping, headers: string[]) =>
  Object.fromEntries(
    FIELD_KEYS.filter((field) => mapping[field] !== null).map((field) => [field, headers[mapping[field] as number]]),
  );
