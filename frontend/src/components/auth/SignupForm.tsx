"use client";

import { useRouter } from "next/navigation";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@/components/ui/Button";
import { PasswordField } from "@/components/ui/PasswordField";
import { Spinner } from "@/components/ui/Spinner";
import { TextField } from "@/components/ui/TextField";
import { api } from "@/lib/api";
import { signupSchema, type SignupValues } from "@/lib/schemas/auth";
import { FormError } from "./FormError";
import { GoogleButton, OrDivider } from "./GoogleButton";
import { RolePicker } from "./RolePicker";

export function SignupForm() {
  const router = useRouter();
  const {
    register,
    handleSubmit,
    setError,
    control,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<SignupValues>({
    resolver: zodResolver(signupSchema),
    defaultValues: { role: "accountant" },
  });

  // The role cards aren't a normal input, so we read and set the value by hand.
  const role = useWatch({ control, name: "role" });

  // Runs only when the role, email and password pass signupSchema.
  async function onSubmit(values: SignupValues) {
    try {
      await api("/api/auth/signup", { method: "POST", body: values });
      router.push("/dashboard");
    } catch (error) {
      setError("root", { message: error instanceof Error ? error.message : "Could not create your account." });
    }
  }

  return (
    <>
      <h1 className="heading mt-6 text-[26px] font-bold short:mt-4">Create your free account</h1>
      <p className="mt-1.5 text-[15px] text-subtle">Pick how you’ll use GSTMatch.</p>

      <GoogleButton role={role} />
      <OrDivider />

      <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-3.5 short:gap-3">
        <RolePicker value={role} onChange={(newRole) => setValue("role", newRole)} />
        <TextField
          label="Email"
          type="email"
          autoComplete="email"
          placeholder="you@example.in"
          error={errors.email?.message}
          {...register("email")}
        />
        <PasswordField
          autoComplete="new-password"
          placeholder="At least 8 characters"
          error={errors.password?.message}
          {...register("password")}
        />

        <FormError message={errors.root?.message} />

        <Button type="submit" disabled={isSubmitting} className="mt-1 rounded-xl py-3.5">
          {isSubmitting && <Spinner />}
          {isSubmitting ? "Creating account…" : "Create account"}
        </Button>
      </form>
    </>
  );
}
