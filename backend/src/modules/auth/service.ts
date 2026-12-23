import { createHash, randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { env } from "../../config/env.js";
import { db } from "../../db.js";
import type { User } from "../../generated/prisma/client.js";
import { sendEmail } from "../../lib/email.js";
import { HttpError } from "../../lib/httpError.js";
import type { LoginInput, PublicUser, ResetPasswordInput, Role, SignupInput } from "./schema.js";

// 12 rounds takes about a quarter of a second: slow for anyone guessing
// passwords, fine for a person logging in. Tests use 4 to stay fast.
const BCRYPT_ROUNDS = env.NODE_ENV === "test" ? 4 : 12;
const RESET_LINK_MINUTES = 60;

export const WRONG_LOGIN = "Wrong email or password. If you signed up with Google, use Continue with Google.";
export const BAD_RESET_LINK = "This reset link is invalid or has expired. Ask for a new one.";

export const toPublicUser = (user: User): PublicUser => ({
  id: user.id,
  email: user.email,
  role: user.role,
  name: user.name,
  currentClientId: user.currentClientId,
});

// Postgres refused a duplicate value in a unique column (two sign-ups at the same moment)
const isUniqueViolation = (error: unknown) => (error as { code?: string } | null)?.code === "P2002";

// Tokens are random, so a fast hash is enough (unlike passwords).
export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export const signup = async ({ role, email, password }: SignupInput): Promise<User> => {
  const taken = new HttpError(409, "An account with this email already exists. Log in instead.");
  if (await db.user.findUnique({ where: { email } })) throw taken;

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  try {
    return await db.user.create({ data: { email, role, passwordHash } });
  } catch (error) {
    if (isUniqueViolation(error)) throw taken;
    throw error;
  }
};

// Made once, then compared against when the email doesn't exist, so a wrong
// email takes as long as a wrong password and doesn't reveal who has an account.
let dummyHash: string | undefined;

export const login = async ({ email, password }: LoginInput): Promise<User> => {
  const user = await db.user.findUnique({ where: { email } });
  dummyHash ??= await bcrypt.hash("no-such-user-password", BCRYPT_ROUNDS);

  const matches = await bcrypt.compare(password, user?.passwordHash ?? dummyHash);
  if (!user?.passwordHash || !matches) throw new HttpError(401, WRONG_LOGIN);
  return user;
};

// Always looks the same to the caller, whether or not the email has an account.
export const requestPasswordReset = async (email: string): Promise<void> => {
  const user = await db.user.findUnique({ where: { email } });
  if (!user) return;

  // only the newest link should work
  await db.passwordResetToken.updateMany({
    where: { userId: user.id, usedAt: null },
    data: { usedAt: new Date() },
  });

  const token = randomBytes(32).toString("base64url");
  await db.passwordResetToken.create({
    data: {
      userId: user.id,
      tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + RESET_LINK_MINUTES * 60 * 1000),
    },
  });

  const link = `${env.CLIENT_ORIGIN}/reset-password?token=${token}`;
  await sendEmail({
    to: user.email,
    subject: "Reset your GSTMatch password",
    text: [
      "Someone (hopefully you) asked to reset your GSTMatch password.",
      "",
      `Choose a new password here: ${link}`,
      "",
      `The link works once, for ${RESET_LINK_MINUTES} minutes. If you didn't ask for this, ignore this email.`,
    ].join("\n"),
  });
};

export const resetPassword = async ({ token, password }: ResetPasswordInput): Promise<void> => {
  const record = await db.passwordResetToken.findUnique({ where: { tokenHash: hashToken(token) } });
  if (!record || record.usedAt || record.expiresAt < new Date()) throw new HttpError(400, BAD_RESET_LINK);

  // Claim the token first, so two clicks at once can't both use it.
  const claimed = await db.passwordResetToken.updateMany({
    where: { id: record.id, usedAt: null },
    data: { usedAt: new Date() },
  });
  if (claimed.count === 0) throw new HttpError(400, BAD_RESET_LINK);

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  await db.user.update({
    where: { id: record.userId },
    data: {
      passwordHash,
      // the link arrived by email, so the person owns this address
      emailVerifiedAt: new Date(),
      // log out every other device, in case someone else knew the old password
      sessionVersion: { increment: 1 },
    },
  });
};

type GoogleLogin = { googleId: string; email: string; name: string | null; role: Role };

export const loginWithGoogle = async ({ googleId, email, name, role }: GoogleLogin): Promise<User> => {
  const linked = await db.user.findUnique({ where: { googleId } });
  if (linked) return linked;

  const existing = await db.user.findUnique({ where: { email } });
  if (existing) {
    // Google has checked that this person owns the email, so we can link the accounts.
    // If the email was never verified, the password may have been set by someone
    // else who signed up with this address first, so it is removed and their
    // sessions are ended. The owner can set a new password with "Forgot?".
    const unverified = !existing.emailVerifiedAt;
    return db.user.update({
      where: { id: existing.id },
      data: {
        googleId,
        name: existing.name ?? name,
        emailVerifiedAt: existing.emailVerifiedAt ?? new Date(),
        ...(unverified && existing.passwordHash ? { passwordHash: null, sessionVersion: { increment: 1 } } : {}),
      },
    });
  }

  return db.user.create({ data: { email, googleId, name, role, emailVerifiedAt: new Date() } });
};
