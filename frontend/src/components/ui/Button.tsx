import type { ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/cn";

type Variant = "primary" | "secondary" | "ghost";
type Size = "md" | "lg";

const base =
  "inline-flex items-center justify-center gap-2 font-semibold transition " +
  "active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-70 cursor-pointer";

const variants: Record<Variant, string> = {
  primary: "bg-brand text-white hover:bg-brand-hover hover:shadow-[0_6px_18px_-8px_rgba(79,70,229,0.55)]",
  secondary: "border border-line-input bg-white text-ink hover:bg-gray-50",
  ghost: "text-ink hover:bg-black/[0.04]",
};

const sizes: Record<Size, string> = {
  md: "rounded-[10px] px-4 py-2.5 text-[15px]",
  lg: "rounded-xl px-5.5 py-3.5 text-base",
};

// The classes for a button. Use this on a <Link> or <a> that should look
// like a button:  <Link href="/signup" className={buttonStyles()}>Start free</Link>
export function buttonStyles(variant: Variant = "primary", size: Size = "md", className?: string) {
  return cn(base, variants[variant], sizes[size], className);
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  size?: Size;
};

export function Button({ variant, size, className, type = "button", ...props }: ButtonProps) {
  return <button type={type} className={buttonStyles(variant, size, className)} {...props} />;
}
