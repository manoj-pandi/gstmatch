import type { Metadata } from "next";
import { Suspense } from "react";
import { ProcessingRoute } from "@/components/matching/ProcessingRoute";

export const metadata: Metadata = { title: "Matching" };

// /reconciliations/<id>/processing: matching in progress, done or failed.
// It reads the URL, so it sits inside <Suspense>.
export default function Page() {
  return (
    <Suspense fallback={null}>
      <ProcessingRoute />
    </Suspense>
  );
}
