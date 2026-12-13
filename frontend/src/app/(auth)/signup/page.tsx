import type { Metadata } from "next";
import { AuthTabs } from "@/components/auth/AuthTabs";
import { SignupForm } from "@/components/auth/SignupForm";

export const metadata: Metadata = { title: "Sign up" };

export default function SignupPage() {
  return (
    <>
      <AuthTabs active="signup" />
      <SignupForm />
    </>
  );
}
