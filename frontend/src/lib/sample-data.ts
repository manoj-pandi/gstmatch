// The made-up business used for "Try with sample data".
// Every number agrees with the rest of the design:
// 24 bills, 22 invoices in GSTR-2B → 19 matched, 2 mismatch, 3 missing, 1 only in 2B.
export const SAMPLE = {
  clientName: "Sri Murugan Hardware",
  gstin: "33AAPFS1234K1Z5",
  month: "November 2026",
  billsChecked: 24,
  matched: 19,
  billsToReview: 3,
  suppliersToContact: 5,
  safeToClaim: 184_600,
  atRisk: 24_800,
};

// Shown to visitors who aren't logged in (sample mode), and for a moment while
// the logged-in user loads from /api/auth/me.
export const PLACEHOLDER_USER = {
  name: "Guest",
  initials: "G",
};
