import type { User } from "@/lib/schemas/auth";

// What to call someone: their Google name, or the start of their email.
// displayName({ name: null, email: "ravi.k@firm.in" })  ->  "ravi.k"
export const displayName = (user: User) => user.name ?? user.email.split("@")[0];

// "Priya Sharma" -> "PS",  "ravi.k" -> "RA"
export const initialsOf = (name: string) => {
  const words = name.split(/[\s._-]+/).filter(Boolean);
  const letters = words.length > 1 ? words[0][0] + words[1][0] : name.slice(0, 2);
  return letters.toUpperCase();
};

// Only same-site paths are allowed after login, so ?next= can't send people to another website.
export const safeNextPath = (next: string | null | undefined) =>
  next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : "/dashboard";
