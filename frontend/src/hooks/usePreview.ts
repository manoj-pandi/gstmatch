"use client";

import { useSearchParams } from "next/navigation";
import { useCurrentUser } from "@/components/app/CurrentUser";
import { readPreview, type Preview } from "@/lib/preview";

// The preview (sample mode + role) for the current URL. See lib/preview.ts.
// A logged-in user's own role wins over ?as=, except while they look at the
// sample business, where they may preview both roles.
//
// Next.js rule: a component that calls useSearchParams must sit inside a
// <Suspense> boundary, because the query string is only known in the browser.
export function usePreview(): Preview {
  const params = useSearchParams();
  const { user } = useCurrentUser();
  const preview = readPreview(new URLSearchParams(params.toString()));
  return user && !preview.isSample ? { ...preview, role: user.role } : preview;
}
