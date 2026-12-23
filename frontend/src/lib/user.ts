import type { User } from "@/lib/schemas/auth";
import { flash } from "./toast";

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

// For greetings in toasts: the first word of their name, or null. Never the
// email, which can be a work address someone nearby shouldn't read.
// firstNameOf({ name: "Priya Sharma", ... })  ->  "Priya"
export const firstNameOf = (user: Pick<User, "name"> | null | undefined) => user?.name?.trim().split(/\s+/)[0] || null;

// After logging in or signing up: a full page load, not router.push. While
// logged out, the router may have prefetched /dashboard and cached the proxy's
// "go to /login" answer; a fresh load can't reuse that. The welcome toast rides
// along as a one-time flash.
export const goAfterLogin = (path: string, message: string) => {
  flash("success", message);
  window.location.assign(path);
};
