import { z } from "zod";

// Limits from the Module 3 rules (see docs/api-plan.md).
export const MAX_UPLOAD_MB = 10;
export const MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024;
export const MAX_PURCHASE_FILES = 10;
// a purchase file waits this long for its columns to be confirmed
export const STAGING_HOURS = 24;

// GST started in July 2017; there's nothing to reconcile before that.
const FIRST_MONTH = "2017-07";

// The current month in India, whatever time zone the server runs in.
export const currentMonthInIndia = (now = new Date()) =>
  new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 7);

export const createPeriodSchema = z.object({
  month: z
    .string({ error: "Pick a month" })
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Pick a month")
    .refine((month) => month >= FIRST_MONTH, "GST returns start from July 2017.")
    .refine((month) => month <= currentMonthInIndia(), "You can't pick a month that hasn't started yet."),
});

export const confirmMappingSchema = z.object({
  // checked field by field in parsers/purchaseRegister.ts (checkMapping)
  mapping: z.record(z.string(), z.unknown(), { error: "Pick which column is which." }),
});

export type PublicSourceFile = {
  id: string;
  kind: "gstr2b" | "purchase" | "bill";
  // bills (Module 6): reading -> review | unreadable -> saved
  status: "staged" | "saved" | "reading" | "review" | "unreadable";
  name: string;
  size: number;
  rowCount: number;
  warningCount: number;
  uploadedAt: string;
};

export type PeriodSummary = {
  id: string;
  month: string;
  monthLabel: string;
  status: "draft" | "ready" | "matching" | "done" | "failed";
  client: { id: string; name: string; gstin: string };
  gstr2b: null | {
    file: PublicSourceFile;
    invoices: number;
    suppliers: number;
    // rupees, for display
    totalItc: number;
    sections: Record<string, number>;
    notUsed: Record<string, number>;
    skipped: string[];
  };
  purchases: {
    files: PublicSourceFile[];
    // saved rows across all purchase files, and how many have warnings
    rows: number;
    warnings: number;
  };
  // PDF and photo bills read by AI (Module 6)
  bills: {
    files: (PublicSourceFile & { autoChecked: boolean; error: string | null })[];
    // still being read, waiting for review, or unreadable: matching waits for these
    pending: number;
    ai: { enabled: boolean; acknowledged: boolean; maxBills: number };
  };
  ready: boolean;
  // the latest matching run (Module 4)
  match: null | {
    runId: string;
    status: "queued" | "running" | "done" | "failed";
    // files changed after it finished
    stale: boolean;
    error: string | null;
    finishedAt: string | null;
    // a finished run's results exist (the report can open)
    hasResults: boolean;
  };
};
