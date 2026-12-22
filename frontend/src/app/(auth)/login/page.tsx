import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthTabs } from "@/components/auth/AuthTabs";
import { LoginForm, LoginFormWithParams } from "@/components/auth/LoginForm";

export const metadata: Metadata = { title: "Log in" };

// The form reads ?next=, ?error= and ?reset= from the URL, which needs
// <Suspense>. The fallback is the same form without those messages.
export default function LoginPage() {
  return (
    <>
      <AuthTabs active="login" />
      <Suspense fallback={<LoginForm />}>
        <LoginFormWithParams />
      </Suspense>
    </>
  );
}
