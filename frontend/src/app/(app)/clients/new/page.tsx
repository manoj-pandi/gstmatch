import type { Metadata } from "next";
import { Suspense } from "react";
import { AddClientBackdrop, AddClientPage } from "@/components/clients/AddClientPage";

export const metadata: Metadata = { title: "Add a client" };

// /clients/new opens the Add client dialog (the same one the sidebar switcher
// and the dashboard open). Closing it goes back to the dashboard.
export default function Page() {
  return (
    <Suspense fallback={<AddClientBackdrop />}>
      <AddClientPage />
    </Suspense>
  );
}
