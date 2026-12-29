import type { Metadata } from "next";
import { Suspense } from "react";
import { SharedReport } from "@/components/share/SharedReport";

// The view-only shared report: not for search engines, and the page's address
// (which holds the token) is never sent to other sites as a referrer.
export const metadata: Metadata = {
  title: "Shared report",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

// /share/<token>: public, no login (proxy.ts doesn't guard /share).
export default function Page() {
  return (
    <Suspense fallback={null}>
      <SharedReport />
    </Suspense>
  );
}
