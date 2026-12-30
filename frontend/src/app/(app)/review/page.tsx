import type { Metadata } from "next";
import { Suspense } from "react";
import { ReviewHome } from "@/components/review/ReviewHome";

export const metadata: Metadata = { title: "Review bills" };

// /review: "Review bills" in the sidebar opens the picked client's latest
// month with AI-read bills to check (Module 6).
export default function Page() {
  return (
    <Suspense fallback={null}>
      <ReviewHome />
    </Suspense>
  );
}
