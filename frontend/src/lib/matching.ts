// Matching (Module 4) as the API sends it: see backend/src/modules/matching/schema.ts.
import { api } from "./api";

export type Bucket = "matched" | "mismatch" | "missing_in_2b" | "only_in_2b";
export type StepState = "done" | "active" | "waiting" | "skipped" | "failed";
export type MatchStep = { key: string; title: string; detail: string; state: StepState };

// money in rupees
export type MatchTotals = {
  counts: Record<Bucket, number>;
  duplicates: number;
  billsCompared: number;
  invoicesCompared: number;
  safeToClaim: number;
  atRisk: number;
  itcNotAvailable: number;
  suppliersToContact: number;
  notUsed: { b2ba: number; cdnr: number };
};

export type MatchRun = {
  id: string;
  status: "queued" | "running" | "done" | "failed";
  step: string;
  stale: boolean;
  error: string | null;
  attempts: number;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
};

export type MatchStatus = {
  period: {
    id: string;
    month: string;
    monthLabel: string;
    status: "draft" | "ready" | "matching" | "done" | "failed";
    client: { id: string; name: string; gstin: string };
  };
  run: MatchRun | null;
  steps: MatchStep[];
  totals: MatchTotals | null;
  hasResults: boolean;
  activity: { at: string; message: string }[];
};

export type MatchFlag = { code: string; text: string };

export type MatchResult = {
  id: string;
  bucket: Bucket;
  rule: string;
  confidence: "high" | "medium";
  supplierGstin: string | null;
  supplierName: string | null;
  invoiceNo: string | null;
  invoiceDate: string | null;
  bookTax: number | null;
  portalTax: number | null;
  amountAtRisk: number;
  counted: boolean;
  flags: MatchFlag[];
  reasonText: string;
  supplierMessage: string | null;
};

export type ResultsPage = {
  runId: string;
  stale: boolean;
  finishedAt: string | null;
  totals: MatchTotals;
  page: number;
  pageSize: number;
  total: number;
  pages: number;
  results: MatchResult[];
};

const base = (periodId: string) => `/api/periods/${encodeURIComponent(periodId)}`;

export const startMatching = async (periodId: string) =>
  (await api<{ match: MatchStatus }>(`${base(periodId)}/match`, { method: "POST" })).match;

// Polled every 2 s: each try gives up after 8 s and the page simply tries again.
export const STATUS_TIMEOUT_MS = 8_000;
export const fetchMatchStatus = async (periodId: string) =>
  (await api<{ match: MatchStatus }>(`${base(periodId)}/match`, { timeoutMs: STATUS_TIMEOUT_MS })).match;

export const fetchResults = (periodId: string, { bucket, q, page = 1 }: { bucket?: Bucket; q?: string; page?: number } = {}) => {
  const params = new URLSearchParams();
  if (bucket) params.set("bucket", bucket);
  if (q) params.set("q", q);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return api<ResultsPage>(`${base(periodId)}/results${query ? `?${query}` : ""}`);
};

// How each bucket is named and coloured (matches StatusPill).
export const BUCKET_LABELS: Record<Bucket, string> = {
  matched: "Matched",
  mismatch: "Mismatch",
  missing_in_2b: "Missing in 2B",
  only_in_2b: "Only in 2B",
};

export const BUCKET_PILL: Record<Bucket, "matched" | "mismatch" | "missing" | "onlyIn2b"> = {
  matched: "matched",
  mismatch: "mismatch",
  missing_in_2b: "missing",
  only_in_2b: "onlyIn2b",
};

// "₹1,23,456.78" (paise shown only when there are some)
export const rupees = (amount: number) =>
  `₹${amount.toLocaleString("en-IN", { minimumFractionDigits: Number.isInteger(amount) ? 0 : 2, maximumFractionDigits: 2 })}`;

// "2026-11-05" -> "05/11/2026"
export const showDate = (iso: string | null) => (iso ? iso.split("-").reverse().join("/") : "");
