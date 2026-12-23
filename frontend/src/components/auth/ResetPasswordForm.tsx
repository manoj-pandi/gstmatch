"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@/components/ui/Button";
import { PasswordField } from "@/components/ui/PasswordField";
import { Spinner } from "@/components/ui/Spinner";
import { api } from "@/lib/api";
import { resetPasswordSchema, type ResetPasswordValues } from "@/lib/schemas/auth";
import { toast } from "@/lib/toast";
import { FormError } from "./FormError";

// Reads ?token= from the reset link. Must be inside <Suspense>.
export const ResetPasswordFormWithParams = () => {
  const params = useSearchParams();
  return <ResetPasswordForm token={params.get("token")} />;
};

export const ResetPasswordForm = ({ token }: { token?: string | null }) => {
  const router = useRouter();
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<ResetPasswordValues>({ resolver: zodResolver(resetPasswordSchema) });

  const onSubmit = async ({ password }: ResetPasswordValues) => {
    try {
      await api("/api/auth/reset-password", { method: "POST", body: { token, password } });
      toast.success("Password changed. Log in with your new password");
      router.push("/login");
    } catch (error) {
      setError("root", { message: error instanceof Error ? error.message : "Could not change your password." });
    }
  };

  // opened without a token, e.g. a link cut short by an email app
  if (!token) {
    return (
      <>
        <h1 className="heading text-[26px] font-bold">This link is incomplete</h1>
        <p className="mt-2 text-[15px] text-subtle">Open the link from your email again, or ask for a new one.</p>
        <Link href="/forgot-password" className="mt-6 inline-block text-sm font-semibold text-brand hover:text-brand-hover">
          Send me a new link →
        </Link>
      </>
    );
  }

  return (
    <>
      <h1 className="heading text-[26px] font-bold">Choose a new password</h1>
      <p className="mt-1.5 text-[15px] text-subtle">You’ll be logged out on your other devices.</p>

      <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-6 flex flex-col gap-3.5 short:mt-4 short:gap-3">
        <PasswordField
          label="New password"
          autoComplete="new-password"
          placeholder="At least 8 characters"
          error={errors.password?.message}
          {...register("password")}
        />
        <PasswordField
          label="Type it again"
          autoComplete="new-password"
          placeholder="Same password"
          error={errors.confirm?.message}
          {...register("confirm")}
        />

        <FormError message={errors.root?.message} />
        {errors.root?.message && (
          <Link href="/forgot-password" className="text-sm font-semibold text-brand hover:text-brand-hover">
            Send me a new link →
          </Link>
        )}

        <Button type="submit" disabled={isSubmitting} className="mt-1 rounded-xl py-3.5">
          {isSubmitting && <Spinner />}
          {isSubmitting ? "Saving…" : "Save new password"}
        </Button>
      </form>
    </>
  );
};
