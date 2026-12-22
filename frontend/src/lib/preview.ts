import type { Role } from "@/lib/schemas/auth";

// "Preview" = what the app pages show before real accounts exist:
//   ?sample=1   fill the pages with the made-up sample business
//   ?as=owner   show the business-owner wording instead of the accountant one
//
// Keeping this in the URL (not in React state) means a link like
// /dashboard?sample=1 from the landing page opens straight into sample mode,
// and moving between app pages keeps the same preview.
//
// For a logged-in user, `role` comes from their account instead (see hooks/usePreview.ts).
export type Preview = {
  isSample: boolean;
  role: Role;
};

export const DEFAULT_PREVIEW: Preview = { isSample: false, role: "accountant" };

// Read the preview from the URL's query string.
export function readPreview(params: URLSearchParams): Preview {
  return {
    isSample: params.get("sample") === "1",
    role: params.get("as") === "owner" ? "owner" : "accountant",
  };
}

// Build a link that keeps the current preview.
// previewHref("/reports", { isSample: true, role: "owner" })  ->  "/reports?sample=1&as=owner"
export function previewHref(path: string, preview: Preview) {
  const params = new URLSearchParams();
  if (preview.isSample) params.set("sample", "1");
  if (preview.role === "owner") params.set("as", "owner");
  const query = params.toString();
  return query ? `${path}?${query}` : path;
}
