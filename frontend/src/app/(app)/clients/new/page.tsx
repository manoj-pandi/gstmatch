import type { Metadata } from "next";
import { ComingSoon } from "@/components/app/ComingSoon";

export const metadata: Metadata = { title: "Add a client" };

// Stand-in until Module 2 (Clients) builds the real page.
export default function Page() {
  return <ComingSoon title="Add a client" module="Module 2: Clients" />;
}
