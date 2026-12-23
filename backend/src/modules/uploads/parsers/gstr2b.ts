import { HttpError } from "../../../lib/httpError.js";
import { GST_STATES, normaliseGstin } from "../../../lib/gstin.js";
import {
  type Cell,
  cellText,
  headerKey,
  monthFromGstPeriod,
  monthLabel,
  monthNumberFromName,
  parseAmount,
  parseDate,
} from "./cells.js";
import { MAX_ROWS, type Sheet, tooManyRows } from "./readFile.js";

// GSTR-2B: the invoices and notes that suppliers filed for this client, as the
// GST portal shows them. Two download formats, one result:
//
// JSON  { data: { gstin, rtnprd: "112026", docdata: { b2b: [{ ctin, trdnm, supfildt,
//         supprd, inv: [{ inum, dt, val, typ, pos, rev, itcavl, rsn, items: [{ txval,
//         igst, cgst, sgst, cess }] }] }], b2ba: [... inv also has oinum, oidt],
//         cdnr: [... nt: [{ ntnum, typ: "C" | "D", dt, ... }]], isd, impg, ... } } }
// Excel a "Read me" sheet with GSTIN / Financial Year / Tax Period, and one sheet per
//       section (B2B, B2BA, B2B-CDNR, ...) with two header rows. Columns are found by
//       their header text, so small layout changes on the portal don't break us.
//
// b2b, b2ba and cdnr are read. Other sections are counted as "not used yet".

export type Gstr2bSectionName = "b2b" | "b2ba" | "cdnr";

export type Gstr2bDoc = {
  section: Gstr2bSectionName;
  supplierGstin: string;
  supplierName: string | null;
  documentNo: string;
  documentDate: string; // YYYY-MM-DD
  documentType: string | null;
  originalDocumentNo: string | null;
  originalDocumentDate: string | null;
  placeOfSupply: string | null;
  reverseCharge: boolean;
  itcAvailable: boolean;
  itcReason: string | null;
  // amounts in paise
  taxableValue: number;
  igst: number;
  cgst: number;
  sgst: number;
  cess: number;
  invoiceValue: number | null;
  supplierFiledOn: string | null;
  supplierPeriod: string | null; // "2026-11"
  sourceRow: number | null;
};

export type Gstr2bFile = {
  gstin: string;
  month: string; // "2026-11"
  docs: Gstr2bDoc[];
  // documents in sections we don't read yet, e.g. { isd: 2 }
  notUsed: Record<string, number>;
  // documents we couldn't read, with the reason
  skipped: string[];
};

const NOT_A_2B =
  "This doesn't look like a GSTR-2B file. Download it from the GST portal (Returns → GSTR-2B) as JSON or Excel.";

// ---------- small readers ----------

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const text = (value: unknown, max = 200) => {
  const result = typeof value === "string" || typeof value === "number" ? String(value).trim() : "";
  return result === "" ? null : result.slice(0, max);
};
const paise = (value: unknown) => {
  const amount = parseAmount(typeof value === "number" || typeof value === "string" ? value : null);
  return amount?.ok ? amount.paise : 0;
};
const optionalPaise = (value: unknown) => {
  const amount = parseAmount(typeof value === "number" || typeof value === "string" ? value : null);
  return amount?.ok ? amount.paise : null;
};
const yes = (value: unknown) => /^(y|yes|true)$/i.test(String(value ?? "").trim());

// "Nov-26", "Nov'26", "November 2026", "11-2026", "2026-11", "112026" -> "2026-11".
// A bare month name needs the financial year ("2026-27": April–March).
const looseMonth = (value: Cell, financialYear?: string | null): string | null => {
  const raw = cellText(value);
  if (!raw) return null;
  // "112026" or "11-2026"
  const digits = raw.replace(/[\s/-]/g, "");
  const gst = /^\d{6}$/.test(digits) ? monthFromGstPeriod(digits) : null;
  if (gst) return gst;
  let m = /^(\d{4})-(\d{1,2})$/.exec(raw);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}`;
  m = /^([A-Za-z]{3,9})[\s'’.-]*(\d{2}|\d{4})$/.exec(raw);
  if (m) {
    const month = monthNumberFromName(m[1]);
    const year = m[2].length === 2 ? 2000 + Number(m[2]) : Number(m[2]);
    return month ? `${year}-${String(month).padStart(2, "0")}` : null;
  }
  const month = monthNumberFromName(raw);
  const fy = /^(\d{4})\s*-\s*(\d{2}|\d{4})$/.exec(financialYear ?? "");
  if (month && /^[A-Za-z]+$/.test(raw) && fy) {
    const start = Number(fy[1]);
    return `${month >= 4 ? start : start + 1}-${String(month).padStart(2, "0")}`;
  }
  return null;
};

const sumItems = (doc: Json, field: string) => {
  // tax amounts live in items[]; some exports also put totals on the document
  if (doc[field] !== undefined && doc[field] !== null && doc[field] !== "") return paise(doc[field]);
  return list(doc.items).reduce<number>((sum, item) => sum + (isObject(item) ? paise(item[field]) : 0), 0);
};

const noteType = (value: string | null) => {
  if (!value) return null;
  if (/^c/i.test(value)) return "C";
  if (/^d/i.test(value)) return "D";
  return value.slice(0, 20);
};

// The Excel writes words where the JSON has codes; store the codes either way.
const INVOICE_TYPES: Record<string, string> = {
  regular: "R",
  sezsupplieswithpayment: "SEZWP",
  sezsupplieswithoutpayment: "SEZWOP",
  deemedexp: "DE",
  deemedexports: "DE",
  intrastatesuppliesattractingigst: "CBW",
};
const invoiceType = (value: string | null) => (value ? (INVOICE_TYPES[headerKey(value)] ?? value.slice(0, 20)) : null);

// "27", "27-Maharashtra" or "Maharashtra" -> "27"
const STATE_CODES = new Map(Object.entries(GST_STATES).map(([code, name]) => [headerKey(name), code]));
const stateCode = (value: string) => /^\d{2}/.exec(value)?.[0] ?? STATE_CODES.get(headerKey(value)) ?? null;

// ---------- JSON ----------

const SECTION_DOCS: Record<string, string> = { b2b: "inv", b2ba: "inv", cdnr: "nt" };

const countDocs = (section: unknown) =>
  list(section).reduce<number>((sum, entry) => {
    if (!isObject(entry)) return sum + 1;
    // the document list has a different name per section (inv, nt, doclist, boe...)
    const inner = Object.values(entry).find(Array.isArray);
    return sum + (inner ? inner.length : 1);
  }, 0);

export const parseGstr2bJson = (source: string): Gstr2bFile => {
  let root: unknown;
  try {
    root = JSON.parse(source);
  } catch {
    throw new HttpError(400, "This JSON file is damaged or incomplete. Download it from the portal again.");
  }

  // The portal's file is { chksum, data: {...} }; API exports wrap it once more.
  const candidates = [root, isObject(root) ? root.data : null, isObject(root) && isObject(root.data) ? root.data.data : null];
  const body = candidates.find((c): c is Json => isObject(c) && typeof c.rtnprd === "string" && typeof c.gstin === "string");
  if (!body) {
    // GSTR-2A has b2b at the top with "cfs" flags; a common mix-up
    if (isObject(root) && Array.isArray(root.b2b)) {
      throw new HttpError(400, "This looks like GSTR-2A, not GSTR-2B. Download GSTR-2B from the portal (Returns → GSTR-2B).");
    }
    throw new HttpError(400, NOT_A_2B);
  }

  const month = monthFromGstPeriod(body.rtnprd as string);
  if (!month) throw new HttpError(400, NOT_A_2B);
  const sections = isObject(body.docdata) ? body.docdata : body;

  const file: Gstr2bFile = { gstin: normaliseGstin(body.gstin as string), month, docs: [], notUsed: {}, skipped: [] };

  for (const [name, section] of Object.entries(sections)) {
    if (!Array.isArray(section)) continue;
    const docsKey = SECTION_DOCS[name];
    if (!docsKey) {
      const count = countDocs(section);
      if (count) file.notUsed[name] = count;
      continue;
    }
    for (const supplier of section) {
      if (!isObject(supplier)) continue;
      const supplierGstin = normaliseGstin(text(supplier.ctin) ?? "");
      for (const doc of list(supplier[docsKey])) {
        if (!isObject(doc)) continue;
        const documentNo = text(name === "cdnr" ? doc.ntnum : doc.inum, 50);
        const documentDate = parseDate(text(doc.dt));
        if (supplierGstin.length !== 15 || !documentNo || !documentDate) {
          file.skipped.push(`A ${name.toUpperCase()} document from ${supplierGstin || "an unknown supplier"} has no ${!documentNo ? "number" : !documentDate ? "valid date" : "valid GSTIN"}.`);
          continue;
        }
        file.docs.push({
          section: name as Gstr2bSectionName,
          supplierGstin,
          supplierName: text(supplier.trdnm),
          documentNo,
          documentDate,
          documentType: name === "cdnr" ? noteType(text(doc.typ)) : text(doc.typ, 20),
          originalDocumentNo: name === "b2ba" ? text(doc.oinum, 50) : null,
          originalDocumentDate: name === "b2ba" ? parseDate(text(doc.oidt)) : null,
          placeOfSupply: text(doc.pos, 2),
          reverseCharge: yes(doc.rev),
          // "N" = not available, "T" = temporarily not available
          itcAvailable: !/^[nt]/i.test(String(doc.itcavl ?? "Y")),
          itcReason: text(doc.rsn),
          taxableValue: sumItems(doc, "txval"),
          igst: sumItems(doc, "igst"),
          cgst: sumItems(doc, "cgst"),
          sgst: sumItems(doc, "sgst"),
          cess: sumItems(doc, "cess"),
          invoiceValue: optionalPaise(doc.val),
          supplierFiledOn: parseDate(text(supplier.supfildt)),
          supplierPeriod: monthFromGstPeriod(text(supplier.supprd) ?? ""),
          sourceRow: null,
        });
        if (file.docs.length > MAX_ROWS) throw tooManyRows();
      }
    }
  }
  return file;
};

// ---------- Excel ----------

const SHEET_SECTIONS: Record<string, Gstr2bSectionName> = { b2b: "b2b", b2ba: "b2ba", b2bcdnr: "cdnr", cdnr: "cdnr" };

// The value next to a label like "GSTIN" or "Tax Period" anywhere near the top of any sheet.
const findLabelValue = (sheets: Sheet[], isLabel: (key: string) => boolean): Cell => {
  for (const sheet of sheets) {
    for (const { cells } of sheet.rows.slice(0, 30)) {
      const at = cells.findIndex((cell) => typeof cell === "string" && isLabel(headerKey(cell)));
      if (at === -1) continue;
      const value = cells.slice(at + 1).find((cell) => cellText(cell) !== "");
      if (value !== undefined) return value;
    }
  }
  return null;
};

type Column = { name: string; group: string };

// Two header rows: a group ("Invoice details", "Tax Amount") over the real
// column names. Merged group cells may only hold text in their first column,
// so a group carries on to the right until a new one starts.
const readColumns = (header: Cell[], sub: Cell[]): Column[] => {
  const width = Math.max(header.length, sub.length);
  const columns: Column[] = [];
  let group = "";
  for (let i = 0; i < width; i++) {
    const top = headerKey(cellText(header[i] ?? null));
    const below = headerKey(cellText(sub[i] ?? null));
    if (top) group = top;
    else if (!below) group = "";
    columns.push({ name: below || top, group: top || (below ? group : "") });
  }
  return columns;
};

const isGstinHeader = (key: string) => key.startsWith("gstinofsupplier") || key === "gstin" || key === "suppliergstin";

const parseSectionSheet = (sheet: Sheet, section: Gstr2bSectionName, file: Gstr2bFile) => {
  const headerIndex = sheet.rows.slice(0, 20).findIndex(({ cells }) =>
    cells.some((cell) => typeof cell === "string" && isGstinHeader(headerKey(cell))),
  );
  if (headerIndex === -1) {
    throw new HttpError(400, `We couldn't find the column headings in the ${sheet.name} sheet. Upload the GSTR-2B exactly as downloaded, or the JSON.`);
  }
  const header = sheet.rows[headerIndex];
  const next = sheet.rows[headerIndex + 1];
  // the second header row has no GSTIN in its first column; a data row does
  const hasSubHeader = next !== undefined && !/^\d{2}[A-Z]/.test(cellText(next.cells[0] ?? null));
  const columns = readColumns(header.cells, hasSubHeader ? next.cells : []);

  const isOriginal = (c: Column) => c.group.includes("original") || c.name.includes("original");
  const find = (test: (c: Column) => boolean) => columns.findIndex(test);
  const at = {
    gstin: find((c) => isGstinHeader(c.name)),
    name: find((c) => /tradelegalname|tradename|legalname/.test(c.name)),
    number: find((c) => !isOriginal(c) && /^(invoice|note|creditdebitnote|document)(number|no)/.test(c.name)),
    type: find((c) => !isOriginal(c) && /^(invoice|note|document)type/.test(c.name)),
    date: find((c) => !isOriginal(c) && /^(invoice|note|creditdebitnote|document)date/.test(c.name)),
    value: find((c) => !isOriginal(c) && /^(invoice|note|document)value/.test(c.name)),
    originalNumber: find((c) => isOriginal(c) && /(number|no)$/.test(c.name)),
    originalDate: find((c) => isOriginal(c) && /date$/.test(c.name)),
    pos: find((c) => c.name.startsWith("placeofsupply")),
    reverse: find((c) => c.name.includes("reversecharge")),
    taxable: find((c) => c.name.startsWith("taxablevalue")),
    igst: find((c) => /^(integratedtax|igst)/.test(c.name)),
    cgst: find((c) => /^(centraltax|cgst)/.test(c.name)),
    sgst: find((c) => /^(stateuttax|statetax|sgst)/.test(c.name)),
    cess: find((c) => c.name.startsWith("cess")),
    period: find((c) => c.name.endsWith("period") && c.name !== "taxperiod"),
    filed: find((c) => c.name.includes("filingdate")),
    itc: find((c) => c.name.includes("itcavailability")),
    reason: find((c) => c.name.startsWith("reason")),
  };
  if ([at.gstin, at.number, at.date, at.taxable].some((index) => index === -1)) {
    throw new HttpError(400, `We couldn't recognise the columns in the ${sheet.name} sheet. Upload the GSTR-2B exactly as downloaded, or the JSON.`);
  }

  const cell = (cells: Cell[], index: number): Cell => (index === -1 ? null : (cells[index] ?? null));
  for (const { row, cells } of sheet.rows.slice(headerIndex + (hasSubHeader ? 2 : 1))) {
    const supplierGstin = normaliseGstin(cellText(cell(cells, at.gstin)));
    // totals and notes under the table have no GSTIN
    if (!/^\d{2}[A-Z0-9]{13}$/.test(supplierGstin)) continue;
    const documentNo = cellText(cell(cells, at.number)).slice(0, 50);
    const documentDate = parseDate(cell(cells, at.date));
    if (!documentNo || !documentDate) {
      file.skipped.push(`Row ${row} of ${sheet.name}: no ${!documentNo ? "document number" : "valid date"}.`);
      continue;
    }
    const itcText = cellText(cell(cells, at.itc));
    const type = cellText(cell(cells, at.type)) || null;
    file.docs.push({
      section,
      supplierGstin,
      supplierName: cellText(cell(cells, at.name)).slice(0, 200) || null,
      documentNo,
      documentDate,
      documentType: section === "cdnr" ? noteType(type) : invoiceType(type),
      originalDocumentNo: cellText(cell(cells, at.originalNumber)).slice(0, 50) || null,
      originalDocumentDate: parseDate(cell(cells, at.originalDate)),
      placeOfSupply: stateCode(cellText(cell(cells, at.pos))),
      reverseCharge: yes(cell(cells, at.reverse)),
      itcAvailable: !/^(n|t)/i.test(itcText),
      itcReason: cellText(cell(cells, at.reason)).slice(0, 200) || null,
      taxableValue: paise(cell(cells, at.taxable)),
      igst: paise(cell(cells, at.igst)),
      cgst: paise(cell(cells, at.cgst)),
      sgst: paise(cell(cells, at.sgst)),
      cess: paise(cell(cells, at.cess)),
      invoiceValue: optionalPaise(cell(cells, at.value)),
      supplierFiledOn: parseDate(cell(cells, at.filed)),
      supplierPeriod: looseMonth(cell(cells, at.period)),
      sourceRow: row,
    });
    if (file.docs.length > MAX_ROWS) throw tooManyRows();
  }
};

export const parseGstr2bExcel = (sheets: Sheet[]): Gstr2bFile => {
  const gstin = normaliseGstin(cellText(findLabelValue(sheets, (key) => key === "gstin")));
  const financialYear = cellText(findLabelValue(sheets, (key) => key === "financialyear")) || null;
  const month = looseMonth(findLabelValue(sheets, (key) => key === "taxperiod" || key === "returnperiod"), financialYear);
  const sectionSheets = sheets.filter((sheet) => SHEET_SECTIONS[headerKey(sheet.name)]);

  if (!sectionSheets.length && (!gstin || !month)) throw new HttpError(400, NOT_A_2B);
  if (!/^\d{2}[A-Z0-9]{13}$/.test(gstin) || !month) {
    throw new HttpError(400, "We couldn't find the GSTIN and tax period in this Excel. Upload the GSTR-2B exactly as downloaded, or the JSON.");
  }

  const file: Gstr2bFile = { gstin, month, docs: [], notUsed: {}, skipped: [] };
  for (const sheet of sheets) {
    const key = headerKey(sheet.name);
    const section = SHEET_SECTIONS[key];
    if (section) {
      parseSectionSheet(sheet, section, file);
    } else if (/^(b2bcdnra|cdnra|isd|isda|impg|impgsez|ecom|ecoma)$/.test(key)) {
      // rows that start with a GSTIN or a number are documents
      const count = sheet.rows.filter(({ cells }) => /^\d{2}[A-Z0-9]{13}$/.test(normaliseGstin(cellText(cells[0] ?? null)))).length;
      if (count) file.notUsed[key] = count;
    }
  }
  return file;
};

// ---------- checks and summary ----------

// The file must be this client's, for this month.
// The details let the page show both values side by side and offer a way out.
export const WRONG_GSTIN = "gstr2b_wrong_gstin";
export const WRONG_MONTH = "gstr2b_wrong_month";

export const checkGstr2bBelongsTo = (file: Gstr2bFile, client: { gstin: string }, month: string) => {
  if (file.gstin !== client.gstin) {
    throw new HttpError(
      400,
      `This GSTR-2B is for GSTIN ${file.gstin}, but this client's GSTIN is ${client.gstin}. Check you picked the right client.`,
      { code: WRONG_GSTIN, fileGstin: file.gstin, clientGstin: client.gstin, fileMonth: file.month },
    );
  }
  if (file.month !== month) {
    throw new HttpError(400, `This GSTR-2B is for ${monthLabel(file.month)}, but this page is ${monthLabel(month)}.`, {
      code: WRONG_MONTH,
      fileMonth: file.month,
      periodMonth: month,
    });
  }
};

export type Gstr2bSummary = {
  invoices: number;
  suppliers: number;
  totalItcPaise: number;
  sections: Partial<Record<Gstr2bSectionName, number>>;
  notUsed: Record<string, number>;
  skipped: string[];
};

// Total ITC = tax on documents where ITC is available; credit notes reduce it.
export const summariseGstr2b = (file: Gstr2bFile): Gstr2bSummary => {
  const sections: Partial<Record<Gstr2bSectionName, number>> = {};
  let totalItcPaise = 0;
  for (const doc of file.docs) {
    sections[doc.section] = (sections[doc.section] ?? 0) + 1;
    if (!doc.itcAvailable) continue;
    const tax = doc.igst + doc.cgst + doc.sgst + doc.cess;
    totalItcPaise += doc.section === "cdnr" && doc.documentType === "C" ? -tax : tax;
  }
  return {
    invoices: file.docs.length,
    suppliers: new Set(file.docs.map((doc) => doc.supplierGstin)).size,
    totalItcPaise,
    sections,
    notUsed: file.notUsed,
    skipped: file.skipped.slice(0, 50),
  };
};
