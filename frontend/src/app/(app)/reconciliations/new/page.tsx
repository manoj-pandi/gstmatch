import type { Metadata } from "next";
import { ComingSoon } from "@/components/app/ComingSoon";

export const metadata: Metadata = { title: "New reconciliation" };

// Stand-in until M3 Upload builds the real page.
export default function Page() {
  return <ComingSoon title="New reconciliation" module="M3 Upload" />;
}
