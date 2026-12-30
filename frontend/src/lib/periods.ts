// A month of one client's GST (a "period") and its uploaded files, as the API
// sends them (see docs/api-plan.md, Module 3).

export type SourceFile = {
  id: string;
  kind: "gstr2b" | "purchase" | "bill";
  // purchase files wait in "staged" until the user confirms their columns;
  // bills (Module 6): reading -> review | unreadable -> saved
  status: "staged" | "saved" | "reading" | "review" | "unreadable";
  name: string;
  size: number;
  rowCount: number;
  warningCount: number;
  uploadedAt: string;
};

export type BillFile = SourceFile & { autoChecked: boolean; error: string | null };

export type PeriodStatus = "draft" | "ready" | "matching" | "done" | "failed";

export type PeriodSummary = {
  id: string;
  month: string; // "2026-11"
  monthLabel: string; // "November 2026"
  status: PeriodStatus;
  client: { id: string; name: string; gstin: string };
  gstr2b: null | {
    file: SourceFile;
    invoices: number;
    suppliers: number;
    totalItc: number; // rupees
    sections: Record<string, number>;
    notUsed: Record<string, number>;
    skipped: string[];
  };
  purchases: { files: SourceFile[]; rows: number; warnings: number };
  // PDF and photo bills read by AI (Module 6, demo only)
  bills: {
    files: BillFile[];
    // being read, waiting for review or unreadable: matching waits for these
    pending: number;
    ai: { enabled: boolean; acknowledged: boolean; maxBills: number };
  };
  // files are complete: matching can start (or run again)
  ready: boolean;
  // the latest matching run (Module 4)
  match: null | {
    runId: string;
    status: "queued" | "running" | "done" | "failed";
    // the files changed after it finished
    stale: boolean;
    error: string | null;
    finishedAt: string | null;
    hasResults: boolean;
  };
};

export type PeriodListItem = { id: string; month: string; monthLabel: string; status: PeriodStatus };

// ---------- the column mapping step ----------

export type PurchaseField = {
  key: string;
  label: string;
  required: boolean;
};

export type Cell = string | number | boolean | null;
export type GridRow = { row: number; cells: Cell[] };
// field key -> column index, or null when the file doesn't have it
export type Mapping = Record<string, number | null>;

export type StagedFile = {
  file: SourceFile;
  headerRow: number;
  headers: string[];
  rowCount: number;
  mapping: Mapping;
  mappingSource: "saved" | "guessed";
  preview: GridRow[];
  fields: PurchaseField[];
};

export type RowProblem = { row: number; field: string; message: string };

export type MappingResult = {
  file: SourceFile;
  saved: number;
  skipped: number;
  rowsWithProblems: number;
  problemCount: number;
  problems: RowProblem[];
  summary: PeriodSummary;
};

// ---------- months ----------

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const monthKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;

// "2026-11" -> "November 2026"
export const monthLabel = (month: string) => {
  const [year, number] = month.split("-").map(Number);
  return `${MONTHS[number - 1] ?? month} ${year}`;
};

// GST returns are filed for the month that just ended, so that's the default.
export const previousMonth = (today = new Date()) => monthKey(new Date(today.getFullYear(), today.getMonth() - 1, 1));

// The months to pick from: this month back two years. No future months.
export const monthChoices = (today = new Date(), count = 25) =>
  Array.from({ length: count }, (_, i) => monthKey(new Date(today.getFullYear(), today.getMonth() - i, 1))).filter(
    (month) => month >= "2017-07",
  );

// ---------- files ----------

// Same limits as the backend (backend/src/modules/uploads/schema.ts), checked
// here first so nobody waits for a 10 MB upload that will be refused.
export const MAX_UPLOAD_MB = 10;
export const MAX_PURCHASE_FILES = 10;
export const PHOTO_MESSAGE = "Reading PDF and photo bills comes in a later update. Upload an Excel or CSV for now.";

export const extensionOf = (name: string) => (/\.([a-z0-9]+)$/i.exec(name)?.[1] ?? "").toUpperCase();
const PHOTO_EXTENSIONS = new Set(["PDF", "JPG", "JPEG", "PNG", "HEIC", "HEIF", "WEBP", "GIF", "TIF", "TIFF", "BMP"]);
// what AI reading takes (the server checks the real content again)
const BILL_EXTENSIONS = new Set(["PDF", "JPG", "JPEG", "PNG", "WEBP"]);
export const BILL_ACCEPT = ".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp";

export const isPhotoOrPdf = (file: File) => PHOTO_EXTENSIONS.has(extensionOf(file.name));

export const checkBillFile = (file: File): string | null => {
  const extension = extensionOf(file.name);
  if (extension === "HEIC" || extension === "HEIF") return "This is an HEIC photo (the iPhone format). Export it as JPG and try again.";
  if (!BILL_EXTENSIONS.has(extension)) return "Upload bills as PDF, JPG, PNG or WEBP.";
  if (file.size > MAX_UPLOAD_MB * 1024 * 1024) return `This file is over ${MAX_UPLOAD_MB} MB. Take a smaller photo or scan.`;
  if (file.size === 0) return "This file is empty.";
  return null;
};

// A first check in the browser. The server checks the real content again.
export const checkPurchaseFile = (file: File): string | null => {
  const extension = extensionOf(file.name);
  if (PHOTO_EXTENSIONS.has(extension)) return PHOTO_MESSAGE;
  if (extension === "XLS") return "This is an old Excel file (.xls). Open it in Excel, save it as .xlsx, and upload that.";
  if (file.size > MAX_UPLOAD_MB * 1024 * 1024) return `This file is over ${MAX_UPLOAD_MB} MB. Export a smaller file or split it into parts.`;
  if (file.size === 0) return "This file is empty.";
  return null;
};

export const checkGstr2bFile = (file: File): string | null => {
  const extension = extensionOf(file.name);
  if (extension && !["JSON", "XLSX"].includes(extension)) {
    return "Upload the GSTR-2B as JSON or Excel, exactly as downloaded from the GST portal.";
  }
  if (file.size > MAX_UPLOAD_MB * 1024 * 1024) return `This file is over ${MAX_UPLOAD_MB} MB.`;
  if (file.size === 0) return "This file is empty.";
  return null;
};

// "1.2 MB", "840 KB"
export const formatSize = (bytes: number) =>
  bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

// A cell as the file showed it (dates arrive as "2026-11-03").
export const showCell = (cell: Cell | undefined) => {
  if (cell === null || cell === undefined) return "";
  if (typeof cell === "string" && /^\d{4}-\d{2}-\d{2}$/.test(cell)) return cell.split("-").reverse().join("/");
  if (typeof cell === "number") return cell.toLocaleString("en-IN", { maximumFractionDigits: 2 });
  return String(cell);
};
