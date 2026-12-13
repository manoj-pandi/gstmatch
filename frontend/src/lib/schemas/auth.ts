import { z } from "zod";

// Form rules for log in and sign up. The backend checks the same rules again,
// because anything coming from a browser can't be trusted.

export const ROLES = ["accountant", "owner"] as const;
export type Role = (typeof ROLES)[number];

const email = z.email("Enter a valid email, like you@example.in");

export const loginSchema = z.object({
  email,
  password: z.string().min(1, "Enter your password"),
});

export const signupSchema = z.object({
  role: z.enum(ROLES),
  email,
  password: z.string().min(8, "Use at least 8 characters"),
});

export type LoginValues = z.infer<typeof loginSchema>;
export type SignupValues = z.infer<typeof signupSchema>;
