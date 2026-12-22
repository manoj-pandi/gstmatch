import type { Metadata } from "next";
import { Suspense } from "react";
import { ResetPasswordForm, ResetPasswordFormWithParams } from "@/components/auth/ResetPasswordForm";

export const metadata: Metadata = {
  title: "Choose a new password",
  // the URL holds a one-time token: keep it out of the Referer header sent to other sites
  referrer: "no-referrer",
};

// The form reads ?token= from the URL, which needs <Suspense>. The fallback shows
// the empty form (any non-empty token) until the real token is read; it can't be
// submitted before then because the page isn't interactive yet.
export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<ResetPasswordForm token="loading" />}>
      <ResetPasswordFormWithParams />
    </Suspense>
  );
}
