import type { InputHTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/cn";

// Shared look for every text input. Exported so PasswordField can reuse it.
export const inputStyles =
  "w-full rounded-[10px] border bg-white px-3.5 py-3 text-[15px] text-ink transition " +
  "placeholder:text-gray-400 focus:border-brand focus:shadow-[0_0_0_4px_rgba(79,70,229,0.18)] focus:outline-none";

type TextFieldProps = InputHTMLAttributes<HTMLInputElement> & {
  label: ReactNode;
  error?: string;
};

// A label, an input and an error message under it.
// Works with react-hook-form:  <TextField label="Email" {...register("email")} />
// (in React 19 `ref` is a normal prop, so register's ref passes straight through)
export function TextField({ label, error, id, name, className, ...inputProps }: TextFieldProps) {
  const inputId = id ?? name;
  const errorId = `${inputId}-error`;

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={inputId} className="text-sm font-semibold text-ink">
        {label}
      </label>
      <input
        id={inputId}
        name={name}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        className={cn(inputStyles, error ? "border-bad" : "border-line-input", className)}
        {...inputProps}
      />
      {error && (
        <p id={errorId} className="text-[13px] text-bad">
          {error}
        </p>
      )}
    </div>
  );
}
