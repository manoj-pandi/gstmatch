import type { Metadata } from "next";
import { Suspense } from "react";
import { PeriodPage } from "@/components/upload/PeriodPage";
import { UploadSkeleton } from "@/components/upload/UploadPage";

export const metadata: Metadata = { title: "Upload files" };

// One client's month: /reconciliations/<id>. While files are being collected it
// is the Upload page; Module 4 adds the Processing view for the same URL.
// It reads the URL, so it sits inside <Suspense>.
export default function Page() {
  return (
    <Suspense fallback={<UploadSkeleton />}>
      <PeriodPage />
    </Suspense>
  );
}
