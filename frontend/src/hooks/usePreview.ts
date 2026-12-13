"use client";

import { useSearchParams } from "next/navigation";
import { readPreview, type Preview } from "@/lib/preview";

// The preview (sample mode + role) for the current URL. See lib/preview.ts.
//
// Next.js rule: a component that calls useSearchParams must sit inside a
// <Suspense> boundary, because the query string is only known in the browser.
export function usePreview(): Preview {
  const params = useSearchParams();
  return readPreview(new URLSearchParams(params.toString()));
}
