import type { Metadata } from "next";
import { Suspense } from "react";
import { DashboardLoading, DashboardWithPreview } from "@/components/dashboard/Dashboard";

export const metadata: Metadata = { title: "Dashboard" };

// /dashboard            empty state (no reconciliations yet)
// /dashboard?sample=1   filled with the made-up sample business
// add &as=owner to see the business-owner wording
//
// The page reads the URL in the browser, so a grey placeholder shows until then.
export default function DashboardPage() {
  return (
    <Suspense fallback={<DashboardLoading />}>
      <DashboardWithPreview />
    </Suspense>
  );
}
