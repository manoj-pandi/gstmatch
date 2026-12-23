// Reading single values out of spreadsheet cells: amounts and dates the way
// Indian accounting exports write them. Every function here is pure, so the
// parser tests can feed it anything.

// A cell after reading the file: text, a number, or a date already turned into
// "YYYY-MM-DD" (Excel date cells). Empty cells are null.
export type Cell = string | number | boolean | null;

// Long text is cut, so one odd cell can't blow up the stored rows.
export const MAX_CELL_LENGTH = 200;

export const cellText = (cell: Cell): string => {
  if (cell === null) return "";
  if (typeof cell === "number") return String(cell);
  return String(cell).trim();
};

export const isEmptyCell = (cell: Cell) => cellText(cell) === "";

// ---------- amounts (stored as integer paise while parsing) ----------

export type AmountResult = { ok: true; paise: number } | { ok: false };

// Numbers from Excel are binary floats (0.1 + 0.2 = 0.30000000000000004).
// The tiny nudge makes 1.005 round to 1.01 like a person would expect.
const numberToPaise = (value: number) => Math.round(value * 100 + (value >= 0 ? 1e-7 : -1e-7));

// "₹1,23,456.50", "1 234", "(1,200.00)", "-450", "Rs. 99" -> paise.
// Empty is "no value" (ok with 0 paise is decided by the caller).
export const parseAmount = (cell: Cell): AmountResult | null => {
  if (cell === null || cell === "") return null;
  if (typeof cell === "number") return Number.isFinite(cell) ? { ok: true, paise: numberToPaise(cell) } : { ok: false };
  if (typeof cell === "boolean") return { ok: false };

  let text = cell.trim();
  if (text === "" || text === "-") return null;
  // accountants write negatives in brackets: (1,200.00)
  let negative = false;
  if (/^\(.*\)$/.test(text)) {
    negative = true;
    text = text.slice(1, -1);
  }
  text = text.replace(/^(rs\.?|inr|₹)\s*/i, "").replace(/[₹,\s]/g, "");
  if (text.startsWith("-")) {
    negative = !negative;
    text = text.slice(1);
  }
  const match = /^(\d+)(?:\.(\d*))?$/.exec(text);
  if (!match) return { ok: false };

  // exact decimal arithmetic on the digits: no float rounding surprises
  const rupees = Number(match[1]);
  const decimals = (match[2] ?? "").padEnd(3, "0");
  let paise = rupees * 100 + Number(decimals.slice(0, 2));
  if (Number(decimals[2]) >= 5) paise += 1;
  if (!Number.isSafeInteger(paise)) return { ok: false };
  return { ok: true, paise: negative ? -paise : paise };
};

// 123456 -> "1234.56", the string Prisma stores in a Decimal column.
export const paiseToDecimal = (paise: number) => {
  const sign = paise < 0 ? "-" : "";
  const abs = Math.abs(paise);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
};

// For display: 12345 -> "₹123.45", 1234500 -> "₹12,345".
export const formatPaise = (paise: number) => {
  const rupees = paise / 100;
  const digits = Number.isInteger(rupees) ? 0 : 2;
  return `₹${rupees.toLocaleString("en-IN", { minimumFractionDigits: digits, maximumFractionDigits: 2 })}`;
};

// ---------- dates (kept as "YYYY-MM-DD" strings: no time zones involved) ----------

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

const pad = (n: number) => String(n).padStart(2, "0");

// A real calendar date in a sensible range (GST started in July 2017).
const toIsoDate = (year: number, month: number, day: number): string | null => {
  if (year < 2017 || year > 2099 || month < 1 || month > 12 || day < 1) return null;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (day > daysInMonth) return null;
  return `${year}-${pad(month)}-${pad(day)}`;
};

const fullYear = (year: number) => (year < 100 ? 2000 + year : year);

// Excel stores dates as days since 1899-12-30 (the 1900 leap-year bug is
// already in that offset for every date after February 1900).
const fromExcelSerial = (serial: number) => {
  if (!Number.isFinite(serial) || serial < 1 || serial > 2_958_465) return null;
  const date = new Date(Math.round((serial - 25_569) * 86_400_000));
  return toIsoDate(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
};

// Indian order only: day first. Accepts
//   03/11/2026  3-11-2026  03.11.26  2026-11-03  03-Nov-2026  3 Nov 26  Excel serial 46329
export const parseDate = (cell: Cell): string | null => {
  if (cell === null || typeof cell === "boolean") return null;
  if (typeof cell === "number") return fromExcelSerial(cell);

  const text = cell.trim();
  if (!text) return null;

  // yyyy-mm-dd, maybe followed by a time ("2026-11-03T00:00:00")
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s].*)?$/.exec(text);
  if (m) return toIsoDate(Number(m[1]), Number(m[2]), Number(m[3]));

  // dd/mm/yyyy, dd-mm-yyyy, dd.mm.yy
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/.exec(text);
  if (m) return toIsoDate(fullYear(Number(m[3])), Number(m[2]), Number(m[1]));

  // 03-Nov-2026, 3 Nov 26, 3-November-2026 (Tally's favourite)
  m = /^(\d{1,2})[\s/.-]+([A-Za-z]{3,9})[\s/.,-]+(\d{2}|\d{4})$/.exec(text);
  if (m) {
    const month = MONTHS[m[2].slice(0, 3).toLowerCase()];
    return month ? toIsoDate(fullYear(Number(m[3])), month, Number(m[1])) : null;
  }

  // a serial number that arrived as text ("46329")
  if (/^\d{5}(\.\d+)?$/.test(text)) return fromExcelSerial(Number(text));
  return null;
};

// ---------- months ("2026-11") ----------

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

// "2026-11" -> "November 2026"
export const monthLabel = (month: string) => {
  const [year, number] = month.split("-").map(Number);
  return `${MONTH_NAMES[number - 1] ?? month} ${year}`;
};

// "November" / "nov" -> 11
export const monthNumberFromName = (name: string): number | null =>
  MONTHS[name.trim().toLowerCase().slice(0, 3)] ?? null;

// "2026-11-03" -> "2026-11"
export const monthOfDate = (isoDate: string) => isoDate.slice(0, 7);

// "112026" (GST's MMYYYY) -> "2026-11"
export const monthFromGstPeriod = (value: string): string | null => {
  const m = /^(\d{2})(\d{4})$/.exec(value.trim());
  if (!m || Number(m[1]) < 1 || Number(m[1]) > 12) return null;
  return `${m[2]}-${m[1]}`;
};

// ---------- headers ----------

// "Taxable Value (₹)" -> "taxablevalue": compare headers without case,
// spaces, punctuation or currency signs.
export const headerKey = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, "");
