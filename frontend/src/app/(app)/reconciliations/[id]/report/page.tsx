import type { Metadata } from "next";
import { Suspense } from "react";
import { ReportRoute } from "@/components/matching/ReportRoute";

export const metadata: Metadata = { title: "Report" };

// /reconciliations/<id>/report: the first version of the report (Module 4).
// It reads the URL, so it sits inside <Suspense>.
export default function Page() {
  return (
    <Suspense fallback={null}>
      <ReportRoute />
    </Suspense>
  );
}
