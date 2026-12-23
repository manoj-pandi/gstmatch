import ExcelJS from "exceljs";
import { fileTypeFromBuffer } from "file-type";
import Papa from "papaparse";
import { HttpError } from "../../../lib/httpError.js";
import { type Cell, MAX_CELL_LENGTH } from "./cells.js";
import { inspectZip, ZipRejected } from "./zipGuard.js";

// Turns an uploaded file (bytes in memory) into rows of cells. The file type
// is decided by its content, never by its name: a PDF renamed to .xlsx is
// still a PDF.

export type GridRow = { row: number; cells: Cell[] };
export type Sheet = { name: string; rows: GridRow[] };
export type ReadFile = { kind: "xlsx"; sheets: Sheet[] } | { kind: "csv"; rows: GridRow[] } | { kind: "json"; text: string };

export const MAX_ROWS = 20_000;
// columns past this are ignored: no register needs more
const MAX_COLUMNS = 60;

export const PHOTO_MESSAGE =
  "Reading PDF and photo bills comes in a later update. Upload an Excel or CSV for now.";
export const tooManyRows = () =>
  new HttpError(400, `This file has more than ${MAX_ROWS.toLocaleString("en-IN")} rows. Split it into smaller files and upload them one by one.`);
const unreadable = () => new HttpError(400, "We couldn't read this file. It may be damaged. Download or export it again and retry.");

const PHOTO_TYPES = new Set(["pdf", "jpg", "png", "heic", "heif", "webp", "gif", "tif", "bmp", "avif"]);

// Plain text has no magic bytes; a zero byte means it's some binary format.
const looksLikeText = (buffer: Buffer) => !buffer.subarray(0, 8192).includes(0);

// UTF-8 first (with or without a BOM); old Windows exports fall back to Windows-1252.
const decodeText = (buffer: Buffer) => {
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(buffer);
  } catch {
    return new TextDecoder("windows-1252").decode(buffer);
  }
};

const clip = (text: string) => {
  const trimmed = text.trim();
  return trimmed === "" ? null : trimmed.slice(0, MAX_CELL_LENGTH);
};

// exceljs gives dates as UTC midnight, so the UTC parts are the calendar date.
const isoDate = (date: Date) =>
  Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);

// One exceljs cell value -> text, number, true/false, "YYYY-MM-DD" or null.
const toCell = (value: ExcelJS.CellValue): Cell => {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return isoDate(value);
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "boolean") return value;
  if (typeof value === "string") return clip(value);
  if ("result" in value) return toCell((value.result ?? null) as ExcelJS.CellValue); // formula: its last value
  if ("richText" in value) return clip(value.richText.map((part) => part.text).join(""));
  if ("text" in value && typeof value.text === "string") return clip(value.text); // hyperlink
  return null; // #N/A and other errors
};

const readXlsx = async (buffer: Buffer): Promise<Sheet[]> => {
  let report;
  try {
    report = inspectZip(buffer);
  } catch (error) {
    if (error instanceof ZipRejected && error.message === "too big unpacked") {
      throw new HttpError(400, "This Excel file is too large once unpacked. Split it into smaller files.");
    }
    throw unreadable();
  }
  // checked before exceljs builds anything in memory
  if (Object.values(report.rowsPerSheet).some((rows) => rows > MAX_ROWS + 50)) throw tooManyRows();

  const workbook = new ExcelJS.Workbook();
  try {
    // exceljs's types ask for its own Buffer type; Node's Buffer is what it uses
    await workbook.xlsx.load(buffer as unknown as ExcelJS.Buffer, {
      ignoreNodes: ["dataValidations", "conditionalFormatting", "hyperlinks", "drawing", "picture", "extLst", "tableParts"],
    } as Partial<ExcelJS.XlsxReadOptions>);
  } catch {
    throw unreadable();
  }

  return workbook.worksheets.map((worksheet) => {
    const rows: GridRow[] = [];
    // columnCount walks every row each time it's read, so read it once
    const width = Math.min(worksheet.columnCount, MAX_COLUMNS);
    worksheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
      const cells: Cell[] = [];
      for (let column = 1; column <= width; column++) {
        cells.push(toCell(row.getCell(column).value));
      }
      while (cells.length && cells[cells.length - 1] === null) cells.pop();
      if (cells.length) rows.push({ row: rowNumber, cells });
    });
    return { name: worksheet.name, rows };
  });
};

const readCsv = (text: string): GridRow[] => {
  const parsed = Papa.parse<string[]>(text, { skipEmptyLines: false, preview: MAX_ROWS + 60 });
  if (parsed.data.length >= MAX_ROWS + 60) throw tooManyRows();
  const rows: GridRow[] = [];
  parsed.data.forEach((line, index) => {
    const cells = line.slice(0, MAX_COLUMNS).map(clip);
    while (cells.length && cells[cells.length - 1] === null) cells.pop();
    // row numbers as a spreadsheet would show them (1 = first line)
    if (cells.length) rows.push({ row: index + 1, cells });
  });
  return rows;
};

// `allowed` says which kinds this upload accepts; anything else gets `wrongType`.
export const readUploadedFile = async (
  buffer: Buffer,
  allowed: { xlsx?: boolean; csv?: boolean; json?: boolean },
  wrongType: string,
): Promise<ReadFile> => {
  if (buffer.length === 0) throw new HttpError(400, "This file is empty.");

  const type = await fileTypeFromBuffer(buffer);
  if (type) {
    if (PHOTO_TYPES.has(type.ext)) throw new HttpError(415, allowed.csv ? PHOTO_MESSAGE : wrongType);
    if (type.ext === "cfb" || type.ext === "xls") {
      throw new HttpError(415, "This is an old Excel file (.xls). Open it in Excel, save it as .xlsx, and upload that.");
    }
    if (type.ext === "xlsx" && allowed.xlsx) return { kind: "xlsx", sheets: await readXlsx(buffer) };
    throw new HttpError(415, wrongType);
  }

  if (!looksLikeText(buffer)) throw new HttpError(415, wrongType);
  const text = decodeText(buffer).replace(/^\uFEFF/, "");
  const isJson = /^\s*[{[]/.test(text);
  if (isJson && allowed.json) return { kind: "json", text };
  if (!isJson && allowed.csv) return { kind: "csv", rows: readCsv(text) };
  throw new HttpError(415, wrongType);
};
