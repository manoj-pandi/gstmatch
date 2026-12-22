import type { RequestHandler } from "express";
import { db } from "../db.js";
import { HttpError } from "../lib/httpError.js";
import { toPublicUser } from "../modules/auth/service.js";
import { clearSessionCookie, readSessionToken, SESSION_COOKIE } from "../modules/auth/session.js";

// Put in front of any route that needs a logged-in user; sets req.user.
// The user is loaded from the database on each request, so a password reset
// (which bumps sessionVersion) logs out old cookies right away.
export const requireAuth: RequestHandler = async (req, res, next) => {
  const token: unknown = req.cookies?.[SESSION_COOKIE];
  const session = typeof token === "string" ? readSessionToken(token) : null;
  const user = session ? await db.user.findUnique({ where: { id: session.userId } }) : null;

  if (!session || !user || user.sessionVersion !== session.sessionVersion) {
    // drop a stale cookie so the browser stops sending it
    if (token) clearSessionCookie(res);
    throw new HttpError(401, "Please log in to continue.");
  }

  req.user = toPublicUser(user);
  next();
};
