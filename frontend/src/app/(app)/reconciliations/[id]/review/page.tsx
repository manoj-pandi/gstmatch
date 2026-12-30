import type { Metadata } from "next";
import { Suspense } from "react";
import { ReviewRoute } from "@/components/review/ReviewPage";

export const metadata: Metadata = { title: "Review bills" };

// /reconciliations/<id>/review: check the bills the AI read (Module 6).
// It reads the URL (id, ?sample=1), so it sits inside <Suspense>.
export default function Page() {
  return (
    <Suspense fallback={null}>
      <ReviewRoute />
    </Suspense>
  );
}
