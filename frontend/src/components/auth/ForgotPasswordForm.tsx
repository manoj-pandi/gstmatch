"use client";

import Link from "next/link";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Spinner";
import { TextField } from "@/components/ui/TextField";
import { api } from "@/lib/api";
import { forgotPasswordSchema, type ForgotPasswordValues } from "@/lib/schemas/auth";
import { FormError } from "./FormError";

export const ForgotPasswordForm = () => {
  // the email the link went to, once sent
  const [sentTo, setSentTo] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<ForgotPasswordValues>({ resolver: zodResolver(forgotPasswordSchema) });

  const onSubmit = async (values: ForgotPasswordValues) => {
    try {
      await api("/api/auth/forgot-password", { method: "POST", body: values });
      setSentTo(values.email);
    } catch (error) {
      setError("root", { message: error instanceof Error ? error.message : "Could not send the link." });
    }
  };

  if (sentTo) {
    return (
      <>
        <h1 className="heading text-[26px] font-bold">Check your email</h1>
        {/* the same words whether or not the email has an account, so this page can't be used to find accounts */}
        <p className="mt-2 text-[15px] leading-relaxed text-subtle">
          If <span className="font-semibold text-ink">{sentTo}</span> has a GSTMatch account, we’ve sent it a link to
          choose a new password. The link works once, for 1 hour. Check your spam folder if it doesn’t arrive.
        </p>
        <Link href="/login" className="mt-6 inline-block text-sm font-semibold text-brand hover:text-brand-hover">
          ← Back to log in
        </Link>
      </>
    );
  }

  return (
    <>
      <Link href="/login" className="text-sm font-semibold text-brand hover:text-brand-hover">
        ← Back to log in
      </Link>
      <h1 className="heading mt-5 text-[26px] font-bold short:mt-3">Forgot your password?</h1>
      <p className="mt-1.5 text-[15px] text-subtle">Enter your email and we’ll send you a link to choose a new one.</p>

      <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-6 flex flex-col gap-3.5 short:mt-4 short:gap-3">
        <TextField
          label="Email"
          type="email"
          autoComplete="email"
          placeholder="you@example.in"
          error={errors.email?.message}
          {...register("email")}
        />

        <FormError message={errors.root?.message} />

        <Button type="submit" disabled={isSubmitting} className="mt-1 rounded-xl py-3.5">
          {isSubmitting && <Spinner />}
          {isSubmitting ? "Sending link…" : "Send reset link"}
        </Button>
      </form>
    </>
  );
};
