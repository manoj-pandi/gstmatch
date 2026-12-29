import type { RequestHandler } from "express";
import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import { env } from "../config/env.js";
import { HttpError } from "../lib/httpError.js";

// hand over to our error handler so the reply has the usual { error } shape
const tooMany =
  (message: string): RequestHandler =>
  (_req, _res, next) =>
    next(new HttpError(429, message));

// A loose limit for the whole API, against scripts hammering it.
// The health check is skipped because Render calls it every few seconds.
export const apiRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  skip: (req) => req.path === "/api/health",
  handler: tooMany("Too many requests. Please wait a few minutes and try again."),
});

// Sign-up, login and password-reset routes, per IP. Raised in tests, where every
// request comes from the same address.
export const authRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: env.NODE_ENV === "test" ? 1_000 : 20,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  handler: tooMany("Too many attempts. Please wait 15 minutes and try again."),
});

// Adding clients, per user (requireAuth runs first). Generous for a person
// typing in a client list, tight enough to stop a script filling the table.
export const clientCreateRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: env.NODE_ENV === "test" ? 1_000 : 60,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  keyGenerator: (req) => (req.user ? `client-create:${req.user.id}` : ipKeyGenerator(req.ip ?? "")),
  handler: tooMany("You've added a lot of clients quickly. Please wait a few minutes."),
});

// Failed logins per email, so one account can't be guessed at from many IPs
// (all our traffic arrives through Vercel, so IPs alone are a weak signal).
// Successful logins don't count.
export const loginEmailRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => {
    const email: unknown = req.body?.email;
    return typeof email === "string" ? `login:${email.trim().toLowerCase()}` : ipKeyGenerator(req.ip ?? "");
  },
  handler: tooMany("Too many wrong passwords for this email. Wait 15 minutes, or reset your password."),
});

// File uploads, per user. Reading a file is the most expensive thing the API
// does, so a script can't keep the server busy with them.
export const uploadRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: env.NODE_ENV === "test" ? 1_000 : 60,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  keyGenerator: (req) => (req.user ? `upload:${req.user.id}` : ipKeyGenerator(req.ip ?? "")),
  handler: tooMany("That's a lot of uploads in a short time. Please wait a few minutes."),
});

// The public share page, per IP. A person opening their report a few times is
// fine; a script trying random tokens is stopped (and would need 2^256 tries).
export const shareReadRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: env.NODE_ENV === "test" ? 20 : 60,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  keyGenerator: (req) => `share:${ipKeyGenerator(req.ip ?? "")}`,
  handler: tooMany("Too many requests for shared reports. Please wait a few minutes."),
});
