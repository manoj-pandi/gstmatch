import type { Metadata } from "next";
import { Suspense } from "react";
import { NewReconciliation } from "@/components/upload/NewReconciliation";
import { UploadSkeleton } from "@/components/upload/UploadPage";

export const metadata: Metadata = { title: "New reconciliation" };

// Pick a client and month, then upload (Module 3). Sample mode (?sample=1)
// shows the sample upload instead. The page reads the URL, so it sits inside <Suspense>.
export default function Page() {
  return (
    <Suspense fallback={<UploadSkeleton />}>
      <NewReconciliation />
    </Suspense>
  );
}
