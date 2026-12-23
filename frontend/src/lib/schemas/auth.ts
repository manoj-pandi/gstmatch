import { z } from "zod";

// Form rules for the auth pages. The backend checks the same rules again
// (backend/src/modules/auth/schema.ts), because anything coming from a browser can't be trusted.

export const ROLES = ["accountant", "owner"] as const;
export type Role = (typeof ROLES)[number];

// The logged-in user, as /api/auth/me returns it.
// currentClientId: the client picked in the switcher (Module 2), or null
export type User = { id: string; email: string; role: Role; name: string | null; currentClientId: string | null };

const email = z.email("Enter a valid email, like you@example.in");

// bcrypt (on the backend) only reads the first 72 bytes of a password
const newPassword = z.string().min(8, "Use at least 8 characters").max(72, "Use at most 72 characters");

export const loginSchema = z.object({
  email,
  password: z.string().min(1, "Enter your password"),
});

export const signupSchema = z.object({
  role: z.enum(ROLES),
  email,
  password: newPassword,
});

export const forgotPasswordSchema = z.object({ email });

export const resetPasswordSchema = z
  .object({
    password: newPassword,
    confirm: z.string(),
  })
  .refine((values) => values.password === values.confirm, {
    message: "The two passwords don’t match",
    path: ["confirm"],
  });

export type LoginValues = z.infer<typeof loginSchema>;
export type SignupValues = z.infer<typeof signupSchema>;
export type ForgotPasswordValues = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordValues = z.infer<typeof resetPasswordSchema>;
