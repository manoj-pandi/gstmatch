"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@/components/ui/Button";
import { PasswordField } from "@/components/ui/PasswordField";
import { Spinner } from "@/components/ui/Spinner";
import { TextField } from "@/components/ui/TextField";
import { api } from "@/lib/api";
import { loginSchema, type LoginValues } from "@/lib/schemas/auth";
import { safeNextPath } from "@/lib/user";
import { FormError } from "./FormError";
import { FormNotice } from "./FormNotice";
import { GoogleButton, OrDivider } from "./GoogleButton";

// Messages for ?error=... (set by the backend when Google login goes wrong).
const GOOGLE_ERRORS: Record<string, string> = {
  google: "Google sign-in didn’t work. Please try again, or use your email.",
  google_cancelled: "Google sign-in was cancelled.",
  google_unavailable: "Google sign-in isn’t set up yet. Please use your email for now.",
};

type LoginFormProps = {
  next?: string | null; // where to go after logging in (?next=)
  error?: string | null; // ?error=
  wasReset?: boolean; // ?reset=1, after choosing a new password
};

// Reads ?next=, ?error= and ?reset= from the URL. Must be inside <Suspense>.
export const LoginFormWithParams = () => {
  const params = useSearchParams();
  return <LoginForm next={params.get("next")} error={params.get("error")} wasReset={params.get("reset") === "1"} />;
};

export const LoginForm = ({ next, error, wasReset }: LoginFormProps) => {
  const router = useRouter();
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<LoginValues>({ resolver: zodResolver(loginSchema) });

  // Runs only when the email and password pass loginSchema.
  const onSubmit = async (values: LoginValues) => {
    try {
      await api("/api/auth/login", { method: "POST", body: values });
      router.push(safeNextPath(next));
    } catch (loginError) {
      // "root" is react-hook-form's place for an error about the whole form
      setError("root", { message: loginError instanceof Error ? loginError.message : "Could not log in." });
    }
  };

  return (
    <>
      <h1 className="heading mt-6 text-[26px] font-bold short:mt-4">Welcome back</h1>
      <p className="mt-1.5 text-[15px] text-subtle">Log in to see this month’s matches.</p>

      {wasReset && (
        <div className="mt-4">
          <FormNotice message="Password changed. Log in with your new password." />
        </div>
      )}
      {error && GOOGLE_ERRORS[error] && (
        <div className="mt-4">
          <FormError message={GOOGLE_ERRORS[error]} />
        </div>
      )}

      <GoogleButton />
      <OrDivider />

      {/* noValidate: we show our own error messages instead of the browser's */}
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-3.5 short:gap-3">
        <TextField
          label="Email"
          type="email"
          autoComplete="email"
          placeholder="you@example.in"
          error={errors.email?.message}
          {...register("email")}
        />
        <PasswordField
          autoComplete="current-password"
          placeholder="Your password"
          error={errors.password?.message}
          labelExtra={
            <Link href="/forgot-password" className="text-[13px] text-brand hover:text-brand-hover">
              Forgot?
            </Link>
          }
          {...register("password")}
        />

        <FormError message={errors.root?.message} />

        <Button type="submit" disabled={isSubmitting} className="mt-1 rounded-xl py-3.5">
          {isSubmitting && <Spinner />}
          {isSubmitting ? "Logging in…" : "Log in"}
        </Button>
      </form>
    </>
  );
};
