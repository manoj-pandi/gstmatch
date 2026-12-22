import type { Request, RequestHandler, Response } from "express";
import { z } from "zod";
import { env } from "../../config/env.js";
import { parseBody } from "../../lib/validate.js";
import { finishGoogleLogin, isGoogleConfigured, startGoogleLogin } from "./google.js";
import {
  forgotPasswordSchema,
  googleStartSchema,
  loginSchema,
  resetPasswordSchema,
  ROLES,
  signupSchema,
} from "./schema.js";
import { login, loginWithGoogle, requestPasswordReset, resetPassword, signup, toPublicUser } from "./service.js";
import { baseCookieOptions, clearSessionCookie, setSessionCookie } from "./session.js";

export const signupHandler: RequestHandler = async (req, res) => {
  const user = await signup(parseBody(signupSchema, req.body));
  setSessionCookie(res, user);
  res.status(201).json({ user: toPublicUser(user) });
};

export const loginHandler: RequestHandler = async (req, res) => {
  const user = await login(parseBody(loginSchema, req.body));
  setSessionCookie(res, user);
  res.json({ user: toPublicUser(user) });
};

export const logoutHandler: RequestHandler = (_req, res) => {
  clearSessionCookie(res);
  res.status(204).end();
};

// requireAuth has already loaded the user
export const meHandler: RequestHandler = (req, res) => {
  res.json({ user: req.user });
};

export const forgotPasswordHandler: RequestHandler = async (req, res) => {
  const { email } = parseBody(forgotPasswordSchema, req.body);
  // Not awaited: answering before the email is sent means the reply takes the
  // same time whether or not the account exists.
  requestPasswordReset(email).catch((error: unknown) => {
    console.error(`[${req.id}] password reset email failed`, error);
  });
  res.status(202).json({ message: "If that email has an account, a reset link is on its way." });
};

export const resetPasswordHandler: RequestHandler = async (req, res) => {
  await resetPassword(parseBody(resetPasswordSchema, req.body));
  // any login cookie in this browser is now out of date
  clearSessionCookie(res);
  res.status(204).end();
};

// ---------- Google ----------

// Holds the state, PKCE verifier and chosen role between leaving for Google and
// coming back. Only sent to the Google routes, and only for 10 minutes.
const GOOGLE_COOKIE = "google_login";
const googleCookieOptions = () => ({ ...baseCookieOptions(), path: "/api/auth/google" });

const googleCookieSchema = z.object({
  state: z.string().min(1),
  codeVerifier: z.string().min(1),
  role: z.enum(ROLES),
});

const readGoogleCookie = (req: Request) => {
  try {
    const raw: unknown = req.cookies?.[GOOGLE_COOKIE];
    return typeof raw === "string" ? googleCookieSchema.parse(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
};

// Login problems go back to the login page, which shows a message for each reason.
const backToLogin = (res: Response, reason: "google" | "google_cancelled" | "google_unavailable") => {
  res.clearCookie(GOOGLE_COOKIE, googleCookieOptions());
  res.redirect(`${env.CLIENT_ORIGIN}/login?error=${reason}`);
};

export const googleStartHandler: RequestHandler = async (req, res) => {
  if (!isGoogleConfigured()) return backToLogin(res, "google_unavailable");

  const { role } = googleStartSchema.parse(req.query);
  const { url, state, codeVerifier } = await startGoogleLogin();
  res.cookie(GOOGLE_COOKIE, JSON.stringify({ state, codeVerifier, role }), {
    ...googleCookieOptions(),
    maxAge: 10 * 60 * 1000,
  });
  res.redirect(url);
};

export const googleCallbackHandler: RequestHandler = async (req, res) => {
  const { code, state, error } = req.query;
  // the person pressed "Cancel" on Google's page
  if (typeof error === "string") return backToLogin(res, "google_cancelled");

  const saved = readGoogleCookie(req);
  if (!saved || typeof code !== "string" || state !== saved.state) return backToLogin(res, "google");

  try {
    const profile = await finishGoogleLogin(code, saved.codeVerifier);
    const user = await loginWithGoogle({ ...profile, role: saved.role });
    res.clearCookie(GOOGLE_COOKIE, googleCookieOptions());
    setSessionCookie(res, user);
    res.redirect(`${env.CLIENT_ORIGIN}/dashboard`);
  } catch (loginError) {
    console.error(`[${req.id}] Google login failed`, loginError);
    backToLogin(res, "google");
  }
};
