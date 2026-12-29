import type { Metadata } from "next";
import { Suspense } from "react";
import { ReportRoute } from "@/components/report/ReportRoute";

export const metadata: Metadata = { title: "Report" };

// /reconciliations/<id>/report: the full report (Module 5).
// It reads the URL (id, tab, search...), so it sits inside <Suspense>.
export default function Page() {
  return (
    <Suspense fallback={null}>
      <ReportRoute />
    </Suspense>
  );
}
