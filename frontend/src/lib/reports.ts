import { api, ApiError } from "@/lib/api";
import type { Bucket, MatchResult, MatchTotals } from "@/lib/matching";

// Module 5: the Report, Reports and shared pages talk to the API through here.
// Money is rupees (numbers), like the rest of the API.

export type ResultTab = "all" | Bucket | "duplicates";
export type ResultSort = "risk" | "date" | "supplier" | "order";
export type ResultFlag = "rounding" | "earlier" | "itc" | "check";

export const RESULT_TABS: { key: ResultTab; label: string }[] = [
  { key: "all", label: "All" },
  { key: "matched", label: "Matched" },
  { key: "mismatch", label: "Mismatch" },
  { key: "missing_in_2b", label: "Missing in 2B" },
  { key: "only_in_2b", label: "Only in 2B" },
  { key: "duplicates", label: "Duplicates" },
];

export const RESULT_SORTS: { key: ResultSort; label: string }[] = [
  { key: "risk", label: "Amount at risk" },
  { key: "date", label: "Date (newest)" },
  { key: "supplier", label: "Supplier (A–Z)" },
  { key: "order", label: "Order in your books" },
];

export const RESULT_FLAGS: { key: ResultFlag; label: string; hint: string }[] = [
  { key: "rounding", label: "Rounding gap", hint: "GST differs by under ₹1" },
  { key: "earlier", label: "Earlier month", hint: "Bill from an earlier month, filed this month" },
  { key: "itc", label: "ITC not available", hint: "GSTR-2B says the credit isn’t available" },
  { key: "check", label: "Check by eye", hint: "Medium confidence, date gaps, amendments, bad GSTINs" },
];

export type ReportQuery = { tab: ResultTab; q: string; sort: ResultSort; flags: ResultFlag[]; page: number };

export const DEFAULT_QUERY: ReportQuery = { tab: "all", q: "", sort: "risk", flags: [], page: 1 };

const TAB_KEYS = RESULT_TABS.map((tab) => tab.key);
const SORT_KEYS = RESULT_SORTS.map((sort) => sort.key);
const FLAG_KEYS = RESULT_FLAGS.map((flag) => flag.key);

// The report's view lives in the URL (?tab=&q=&sort=&flags=&page=), so a refresh
// or a link to a colleague opens the same view. Unknown values fall back to the defaults.
export const readReportQuery = (params: URLSearchParams): ReportQuery => {
  const tab = params.get("tab") as ResultTab | null;
  const sort = params.get("sort") as ResultSort | null;
  const page = Number(params.get("page"));
  return {
    tab: tab && TAB_KEYS.includes(tab) ? tab : "all",
    q: (params.get("q") ?? "").slice(0, 100),
    sort: sort && SORT_KEYS.includes(sort) ? sort : "risk",
    flags: (params.get("flags") ?? "").split(",").filter((flag): flag is ResultFlag => FLAG_KEYS.includes(flag as ResultFlag)),
    page: Number.isInteger(page) && page > 1 ? page : 1,
  };
};

// Only what differs from the defaults goes in the URL. `keep` holds other
// parameters to carry along (like ?sample=1).
export const reportQueryString = (query: ReportQuery, keep: Record<string, string> = {}) => {
  const params = new URLSearchParams(keep);
  if (query.tab !== "all") params.set("tab", query.tab);
  if (query.q.trim()) params.set("q", query.q.trim());
  if (query.sort !== "risk") params.set("sort", query.sort);
  if (query.flags.length) params.set("flags", query.flags.join(","));
  if (query.page > 1) params.set("page", String(query.page));
  const text = params.toString();
  return text ? `?${text}` : "";
};

// portalDate: the GSTR-2B invoice's own date (invoiceDate is the bill's)
export type ReportResult = MatchResult & { resolvedIn: string | null; portalDate: string | null };

export type ReportNumbers = {
  billsInBooks: number;
  aiBills: number;
  excelBills: number;
  atRiskNow: number;
  resolvedAmount: number;
  resolvedCount: number;
  suppliersToMessage: number;
};

export type ReportPeriod = {
  id: string;
  month: string;
  monthLabel: string;
  status: "draft" | "ready" | "matching" | "done" | "failed";
  client: { id: string; name: string; gstin: string };
};

export type ReportPage = {
  period: ReportPeriod;
  runId: string;
  stale: boolean;
  finishedAt: string | null;
  totals: MatchTotals;
  report: ReportNumbers;
  query: { tab: ResultTab; q: string; sort: ResultSort; flags: ResultFlag[] };
  tabCounts: Record<ResultTab, number>;
  page: number;
  pageSize: number;
  total: number;
  pages: number;
  results: ReportResult[];
};

export type SupplierIssue = {
  resultId: string;
  invoiceNo: string | null;
  invoiceDate: string | null;
  bucket: Bucket;
  amountAtRisk: number;
  text: string;
  plain: string;
};

export type SupplierGroup = {
  key: string;
  supplierName: string | null;
  supplierGstin: string | null;
  amountAtRisk: number;
  issues: SupplierIssue[];
  subject: string;
  message: string;
};

export type SupplierMessages = { period: ReportPeriod; atRiskNow: number; resolvedCount: number; suppliers: SupplierGroup[] };

export type ClientView = {
  client: { name: string; gstin: string };
  month: string;
  monthLabel: string;
  sharedBy: string | null;
  expiresAt: string | null;
  matchedAt: string | null;
  numbers: { safeToClaim: number; atRisk: number; billsInBooks: number; matched: number; needFix: number; onlyIn2b: number; resolved: number };
  suppliers: { name: string; gstin: string | null; amountAtRisk: number; kind: "mismatch" | "missing"; lines: string[] }[];
};

export type ShareStatus =
  | { active: false }
  | { active: true; createdAt: string; expiresAt: string; viewCount: number; lastViewedAt: string | null };

export type ReportStatus = "not_started" | "files_uploaded" | "matching" | "failed" | "stale" | "needs_action" | "report_ready" | "all_settled";

export type ReportRow = {
  id: string;
  month: string;
  monthLabel: string;
  status: ReportStatus;
  statusLabel: string;
  hasResults: boolean;
  matchedAt: string | null;
  bills: number;
  matched: number;
  safeToClaim: number;
  atRiskMatched: number;
  atRiskNow: number;
  resolvedAmount: number;
  resolvedCount: number;
  resolvedIn: string[];
};

export type ReportList = {
  client: { id: string; name: string; gstin: string };
  summary: { monthsChecked: number; range: string; safeToClaim: number; wonBack: number; stillAtRisk: number; atRiskMonths: string[] };
  months: ReportRow[];
};

const base = (periodId: string) => `/api/periods/${encodeURIComponent(periodId)}`;

export const fetchReport = (periodId: string, query: ReportQuery) => {
  const params = new URLSearchParams();
  params.set("tab", query.tab);
  if (query.q.trim()) params.set("q", query.q.trim());
  params.set("sort", query.sort);
  if (query.flags.length) params.set("flags", query.flags.join(","));
  if (query.page > 1) params.set("page", String(query.page));
  return api<ReportPage>(`${base(periodId)}/results?${params.toString()}`);
};

export const fetchSupplierMessages = (periodId: string) => api<SupplierMessages>(`${base(periodId)}/supplier-messages`);

export const fetchClientView = async (periodId: string) => (await api<{ view: ClientView }>(`${base(periodId)}/client-view`)).view;

export const fetchSharedView = async (token: string) => (await api<{ view: ClientView }>(`/api/share/${encodeURIComponent(token)}`)).view;

export const fetchShare = async (periodId: string) => (await api<{ share: ShareStatus }>(`${base(periodId)}/share`)).share;
export const createShare = (periodId: string) => api<{ url: string; expiresAt: string }>(`${base(periodId)}/share`, { method: "POST" });
export const stopShare = (periodId: string) => api(`${base(periodId)}/share`, { method: "DELETE" });

export const fetchReportList = (clientId: string) => api<ReportList>(`/api/clients/${encodeURIComponent(clientId)}/reports`);

// Downloads the Excel file through fetch (not a plain link), so an error shows
// as a message instead of a page of JSON.
export const downloadExcel = async (periodId: string) => {
  let response: Response;
  try {
    response = await fetch(`${base(periodId)}/report.xlsx`, { credentials: "include" });
  } catch {
    throw new ApiError("Can’t reach GSTMatch right now. Check your connection and try again.", 0);
  }
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new ApiError(typeof data?.error === "string" ? data.error : "Couldn’t make the Excel file. Please try again.", response.status);
  }
  const name = /filename="([^"]+)"/.exec(response.headers.get("content-disposition") ?? "")?.[1] ?? "GSTMatch_report.xlsx";
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  // give the browser a moment to start the download before freeing the blob
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
};

// Copy text and say so. Returns whether it worked.
export const copyText = async (text: string) => {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
};

export const whatsappHref = (text: string) => `https://wa.me/?text=${encodeURIComponent(text)}`;
export const mailtoHref = (subject: string, body: string) =>
  `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
