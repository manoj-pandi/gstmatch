// Every app URL in one place, so links never drift apart.
//   <Link href={routes.report(SAMPLE_ID)}>   ->   /reconciliations/sample/report

// The made-up sample reconciliation lives at this id, e.g. /reconciliations/sample/report.
// Real reconciliations (created by Module 3 uploads) get database ids instead.
export const SAMPLE_ID = "sample";

// The view-only share link for the sample report: /share/sample
export const SAMPLE_SHARE_TOKEN = "sample";

export const routes = {
  dashboard: "/dashboard",
  upload: "/reconciliations/new",
  // one client's month: the Upload page while files are collected
  period: (id: string) => `/reconciliations/${id}`,
  processing: (id: string) => `/reconciliations/${id}/processing`,
  review: (id: string) => `/reconciliations/${id}/review`,
  report: (id: string) => `/reconciliations/${id}/report`,
  // the report as the business owner sees it (preview, and Download PDF with ?print=1)
  clientView: (id: string) => `/reconciliations/${id}/client-view`,
  reports: "/reports",
  reviewHome: "/review", // "Review bills" when there's nothing to review yet
  share: (token: string) => `/share/${token}`,
  login: "/login",
  signup: "/signup",
  forgotPassword: "/forgot-password",
  resetPassword: "/reset-password",
};
