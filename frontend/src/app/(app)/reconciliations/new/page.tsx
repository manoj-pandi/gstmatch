import type { Metadata } from "next";
import { ComingSoon } from "@/components/app/ComingSoon";

export const metadata: Metadata = { title: "New reconciliation" };

// Stand-in until Module 3 (Uploads) builds the real page.
export default function Page() {
  return <ComingSoon title="New reconciliation" module="Module 3: Uploads" />;
}
