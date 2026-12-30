import { z } from "zod";
import type { Bucket, Confidence, Flag, Rule } from "./engine/types.js";

// Report rows per page (Module 5)
export const RESULTS_PAGE_SIZE = 25;

export const BUCKETS = ["matched", "mismatch", "missing_in_2b", "only_in_2b"] as const;

// "all" leaves out duplicates; they have their own tab, so they never clutter the list
export const RESULT_TABS = ["all", ...BUCKETS, "duplicates"] as const;
export type ResultTab = (typeof RESULT_TABS)[number];

// risk: amount at risk, highest first (the default) · date: newest first ·
// supplier: A to Z · order: the order of your books
export const RESULT_SORTS = ["risk", "date", "supplier", "order"] as const;
export type ResultSort = (typeof RESULT_SORTS)[number];

// rounding gap · earlier-month bill · ITC not available · worth checking by eye
export const RESULT_FLAGS = ["rounding", "earlier", "itc", "check"] as const;
export type ResultFlag = (typeof RESULT_FLAGS)[number];

// GET /api/periods/:id/results?tab=&q=&sort=&flags=rounding,itc&page=
export const resultsQuerySchema = z.object({
  tab: z.enum(RESULT_TABS, { error: "Pick a valid tab." }).default("all"),
  q: z
    .string()
    .trim()
    .max(100, "Search for at most 100 characters.")
    .optional()
    .transform((value) => value || undefined),
  sort: z.enum(RESULT_SORTS, { error: "Pick a valid sort." }).default("risk"),
  flags: z
    .string()
    .max(100)
    .optional()
    .transform((value) => [...new Set((value ?? "").split(",").map((part) => part.trim()).filter(Boolean))])
    .pipe(z.array(z.enum(RESULT_FLAGS, { error: "Pick valid filters." }))),
  page: z.coerce.number({ error: "Page must be a number." }).int().min(1, "Page must be 1 or more.").max(10_000).default(1),
});
export type ResultsQuery = z.infer<typeof resultsQuerySchema>;

export type StepKey = "reading" | "ai" | "checking" | "matching" | "writing" | "done";
export type StepState = "done" | "active" | "waiting" | "skipped" | "failed";

export type MatchStep = { key: StepKey; title: string; detail: string; state: StepState };

// Money in rupees (numbers with up to 2 decimals) for display, like the period summary.
export type PublicTotals = {
  counts: Record<Bucket, number>;
  duplicates: number;
  billsCompared: number;
  // of those, bills read by AI (Module 6)
  aiBills: number;
  invoicesCompared: number;
  safeToClaim: number;
  atRisk: number;
  itcNotAvailable: number;
  suppliersToContact: number;
  notUsed: { b2ba: number; cdnr: number };
};

export type MatchStatusView = {
  period: {
    id: string;
    month: string;
    monthLabel: string;
    status: "draft" | "ready" | "matching" | "done" | "failed";
    client: { id: string; name: string; gstin: string };
  };
  run: null | {
    id: string;
    status: "queued" | "running" | "done" | "failed";
    step: string;
    stale: boolean;
    // safe to show as is
    error: string | null;
    attempts: number;
    createdAt: string;
    startedAt: string | null;
    finishedAt: string | null;
  };
  steps: MatchStep[];
  // the latest finished run's totals (also while a new run is going)
  totals: PublicTotals | null;
  hasResults: boolean;
  activity: { at: string; message: string }[];
};

export type PublicResult = {
  id: string;
  bucket: Bucket;
  rule: Rule;
  confidence: Confidence;
  supplierGstin: string | null;
  supplierName: string | null;
  invoiceNo: string | null;
  invoiceDate: string | null;
  bookTax: number | null;
  portalTax: number | null;
  amountAtRisk: number;
  counted: boolean;
  flags: Flag[];
  reasonText: string;
  supplierMessage: string | null;
  // "missing in 2B" bills that showed up in a later month’s GSTR-2B: "December 2026"
  resolvedIn: string | null;
  // the GSTR-2B invoice’s own date (invoiceDate is the bill’s), so the report can show both when they differ
  portalDate: string | null;
};
