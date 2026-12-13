"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@/components/ui/Button";
import { PasswordField } from "@/components/ui/PasswordField";
import { Spinner } from "@/components/ui/Spinner";
import { TextField } from "@/components/ui/TextField";
import { api } from "@/lib/api";
import { loginSchema, type LoginValues } from "@/lib/schemas/auth";
import { FormError } from "./FormError";
import { GoogleButton, OrDivider } from "./GoogleButton";

export function LoginForm() {
  const router = useRouter();
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<LoginValues>({ resolver: zodResolver(loginSchema) });

  // Runs only when the email and password pass loginSchema.
  async function onSubmit(values: LoginValues) {
    try {
      await api("/api/auth/login", { method: "POST", body: values });
      router.push("/dashboard");
    } catch (error) {
      // "root" is react-hook-form's place for an error about the whole form
      setError("root", { message: error instanceof Error ? error.message : "Could not log in." });
    }
  }

  return (
    <>
      <h1 className="heading mt-6 text-[26px] font-bold short:mt-4">Welcome back</h1>
      <p className="mt-1.5 text-[15px] text-subtle">Log in to see this month’s matches.</p>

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
}
