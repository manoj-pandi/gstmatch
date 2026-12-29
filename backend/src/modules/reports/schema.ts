// Shapes the Reports API answers with. Money is rupees (numbers with up to
// 2 decimals), dates are ISO strings, like the rest of the API.

// A share token is 32 random bytes in base64url: always 43 characters.
export const SHARE_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
export const SHARE_LINK_DAYS = 30;

// What the business owner's page shows. Nothing else leaves the server on the
// public link: no ids, no emails, no other months.
export type ClientView = {
  client: { name: string; gstin: string };
  month: string;
  monthLabel: string;
  // the accountant's display name, never their email
  sharedBy: string | null;
  // null in the accountant's own preview when no link is active
  expiresAt: string | null;
  matchedAt: string | null;
  numbers: {
    safeToClaim: number;
    // after bills that a later GSTR-2B has (carry-forward)
    atRisk: number;
    billsInBooks: number;
    matched: number;
    needFix: number;
    onlyIn2b: number;
    resolved: number;
  };
  suppliers: { name: string; gstin: string | null; amountAtRisk: number; kind: "mismatch" | "missing"; lines: string[] }[];
};

export type ReportStatus =
  | "not_started"
  | "files_uploaded"
  | "matching"
  | "failed"
  | "stale" // files changed after the last match
  | "needs_action" // credit still at risk
  | "report_ready" // nothing at risk, but bills in GSTR-2B to find in your books (shown as "Settled · N only in GSTR-2B")
  | "all_settled";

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
  // at risk when the month was matched
  atRiskMatched: number;
  // after bills that later months' GSTR-2B have
  atRiskNow: number;
  resolvedAmount: number;
  resolvedCount: number;
  // the months those bills turned up in: ["December 2026"]
  resolvedIn: string[];
};

export type ReportListView = {
  client: { id: string; name: string; gstin: string };
  summary: {
    monthsChecked: number;
    range: string;
    safeToClaim: number;
    wonBack: number;
    stillAtRisk: number;
    atRiskMonths: string[];
  };
  months: ReportRow[];
};
