import { z } from "zod";

// Same rules as frontend/src/lib/schemas/auth.ts. Checked again here because
// anything coming from a browser can't be trusted.

export const ROLES = ["accountant", "owner"] as const;
export type Role = (typeof ROLES)[number];

// What the API sends about a user. Never includes the password hash.
// currentClientId: the client picked in the switcher (Module 2), or null.
export type PublicUser = { id: string; email: string; role: Role; name: string | null; currentClientId: string | null };

const email = z
  .string({ error: "Enter your email" })
  .trim()
  .toLowerCase()
  .max(254, "That email is too long")
  .pipe(z.email("Enter a valid email, like you@example.in"));

// bcrypt only looks at the first 72 bytes, so longer passwords are refused
// instead of being silently cut.
const newPassword = z
  .string({ error: "Enter a password" })
  .min(8, "Use at least 8 characters")
  .max(72, "Use at most 72 characters");

export const signupSchema = z.object({
  role: z.enum(ROLES, { error: "Pick Accountant or Business owner" }),
  email,
  password: newPassword,
});

export const loginSchema = z.object({
  email,
  password: z.string({ error: "Enter your password" }).min(1, "Enter your password").max(200, "Wrong email or password."),
});

export const forgotPasswordSchema = z.object({ email });

export const resetPasswordSchema = z.object({
  token: z.string({ error: "This reset link is incomplete." }).min(20, "This reset link is incomplete.").max(200),
  password: newPassword,
});

// /api/auth/google?role=owner (from the sign-up page). Anything else means accountant.
export const googleStartSchema = z.object({
  role: z.enum(ROLES).catch("accountant"),
});

export type SignupInput = z.infer<typeof signupSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
