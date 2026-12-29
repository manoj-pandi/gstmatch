import type { Metadata } from "next";
import { Suspense } from "react";
import { ClientViewPreview } from "@/components/share/ClientViewPreview";

export const metadata: Metadata = { title: "Preview what they see", robots: { index: false, follow: false } };

// /reconciliations/<id>/client-view: the owner's page as the accountant previews
// or prints it. "(view)" is a route group without the app's sidebar; the login
// check in proxy.ts still covers it (/reconciliations/*).
export default function Page() {
  return (
    <Suspense fallback={null}>
      <ClientViewPreview />
    </Suspense>
  );
}
