import type { Metadata } from "next";
import { Suspense } from "react";
import { ReportsRoute } from "@/components/reports/ReportsRoute";

export const metadata: Metadata = { title: "Reports" };

// /reports: every month of the picked client (Module 5).
// It reads ?sample= from the URL, so it sits inside <Suspense>.
export default function Page() {
  return (
    <Suspense fallback={null}>
      <ReportsRoute />
    </Suspense>
  );
}
