import type { CookieOptions, Response } from "express";
import jwt from "jsonwebtoken";
import { env } from "../../config/env.js";

// The login lives in an httpOnly cookie holding a signed JWT. httpOnly keeps it
// away from page scripts; the browser sends it to /api on the same site
// (thanks to the Vercel rewrite), so no CORS or tokens in localStorage.
export const SESSION_COOKIE = "session";
const SESSION_DAYS = 7;

export const baseCookieOptions = (): CookieOptions => ({
  httpOnly: true,
  // https only in production; localhost runs on plain http
  secure: env.NODE_ENV === "production",
  // sent on normal links into the site (like coming back from Google), not on cross-site form posts
  sameSite: "lax",
  path: "/",
});

type SessionUser = { id: string; sessionVersion: number };

export const createSessionToken = (user: SessionUser) =>
  jwt.sign({ sv: user.sessionVersion }, env.JWT_SECRET, {
    subject: user.id,
    expiresIn: `${SESSION_DAYS}d`,
    algorithm: "HS256",
  });

// null for anything that isn't a valid, unexpired token we signed
export const readSessionToken = (token: string): { userId: string; sessionVersion: number } | null => {
  try {
    const payload = jwt.verify(token, env.JWT_SECRET, { algorithms: ["HS256"] });
    if (typeof payload === "string" || !payload.sub || typeof payload.sv !== "number") return null;
    return { userId: payload.sub, sessionVersion: payload.sv };
  } catch {
    return null;
  }
};

export const setSessionCookie = (res: Response, user: SessionUser) => {
  res.cookie(SESSION_COOKIE, createSessionToken(user), {
    ...baseCookieOptions(),
    maxAge: SESSION_DAYS * 24 * 60 * 60 * 1000,
  });
};

export const clearSessionCookie = (res: Response) => {
  res.clearCookie(SESSION_COOKIE, baseCookieOptions());
};
