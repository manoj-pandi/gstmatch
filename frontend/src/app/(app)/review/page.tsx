import type { Metadata } from "next";
import { ComingSoon } from "@/components/app/ComingSoon";

export const metadata: Metadata = { title: "Review bills" };

// Stand-in until M6 Review builds the real page.
export default function Page() {
  return <ComingSoon title="Review bills" module="M6 Review" />;
}
