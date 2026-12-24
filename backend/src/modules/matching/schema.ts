import { z } from "zod";
import type { Bucket, Confidence, Flag, Rule } from "./engine/types.js";

export const RESULTS_PAGE_SIZE = 50;

export const BUCKETS = ["matched", "mismatch", "missing_in_2b", "only_in_2b"] as const;

// GET /api/periods/:id/results?bucket=&q=&page=
export const resultsQuerySchema = z.object({
  bucket: z.enum(BUCKETS, { error: "Pick a valid status." }).optional(),
  q: z
    .string()
    .trim()
    .max(100, "Search for at most 100 characters.")
    .optional()
    .transform((value) => value || undefined),
  page: z.coerce.number({ error: "Page must be a number." }).int().min(1, "Page must be 1 or more.").max(10_000).default(1),
});

export type StepKey = "reading" | "ai" | "checking" | "matching" | "writing" | "done";
export type StepState = "done" | "active" | "waiting" | "skipped" | "failed";

export type MatchStep = { key: StepKey; title: string; detail: string; state: StepState };

// Money in rupees (numbers with up to 2 decimals) for display, like the period summary.
export type PublicTotals = {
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
};
