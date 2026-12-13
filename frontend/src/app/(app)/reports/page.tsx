import type { Metadata } from "next";
import { ComingSoon } from "@/components/app/ComingSoon";

export const metadata: Metadata = { title: "Reports" };

// Stand-in until M9 Reports builds the real page.
export default function Page() {
  return <ComingSoon title="Reports" module="M9 Reports" />;
}
