import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { env } from "../../config/env.js";
import { db } from "../../db.js";
import { HttpError } from "../../lib/httpError.js";
import { findOwnPeriod } from "../uploads/service.js";
import { SHARE_LINK_DAYS, SHARE_TOKEN_PATTERN } from "./schema.js";
import { buildClientView, loadReport } from "./service.js";

// View-only links for the business owner.
// - The token is 32 random bytes (base64url) and lives only in the URL.
// - The database keeps its SHA-256 hash, so a leaked table gives no working links
//   (and the link can't be shown again later: make a new one instead).
// - One active link per month: making a new one stops the old one.
// - Unknown, expired and revoked links all get the same 404, so nobody can tell them apart.

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

const linkGone = () => new HttpError(404, "This link doesn’t work any more. Ask your accountant for a new one.");

const shareUrl = (token: string) => `${env.CLIENT_ORIGIN}/share/${token}`;

const activeLink = (periodId: string) =>
  db.shareLink.findFirst({ where: { periodId, revokedAt: null }, orderBy: { createdAt: "desc" } });

export const createShare = async (ownerId: string, periodId: string) => {
  const { period, client } = await findOwnPeriod(ownerId, periodId);
  // there must be a finished report to look at (409 otherwise)
  await loadReport(period, client);

  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SHARE_LINK_DAYS * 86_400_000);
  await db.$transaction(async (tx) => {
    await tx.shareLink.updateMany({ where: { periodId: period.id, revokedAt: null }, data: { revokedAt: new Date() } });
    await tx.shareLink.create({ data: { periodId: period.id, createdById: ownerId, tokenHash: hashToken(token), expiresAt } });
  });
  return { url: shareUrl(token), expiresAt: expiresAt.toISOString() };
};

// What the popover shows when it opens again. The URL itself is gone (only its hash is kept).
export const getShare = async (ownerId: string, periodId: string) => {
  const { period } = await findOwnPeriod(ownerId, periodId);
  const link = await activeLink(period.id);
  if (!link || link.expiresAt <= new Date()) return { active: false as const };
  return {
    active: true as const,
    createdAt: link.createdAt.toISOString(),
    expiresAt: link.expiresAt.toISOString(),
    viewCount: link.viewCount,
    lastViewedAt: link.lastViewedAt?.toISOString() ?? null,
  };
};

export const revokeShare = async (ownerId: string, periodId: string) => {
  const { period } = await findOwnPeriod(ownerId, periodId);
  await db.shareLink.updateMany({ where: { periodId: period.id, revokedAt: null }, data: { revokedAt: new Date() } });
};

// PUBLIC: no login. Answers only the one month the link is for.
export const readShared = async (token: string) => {
  if (!SHARE_TOKEN_PATTERN.test(token)) throw linkGone();
  const tokenHash = hashToken(token);
  const link = await db.shareLink.findUnique({ where: { tokenHash } });
  // the lookup already matched the hash; compare again in constant time anyway
  if (!link || !timingSafeEqual(Buffer.from(link.tokenHash, "hex"), Buffer.from(tokenHash, "hex"))) throw linkGone();
  if (link.revokedAt || link.expiresAt <= new Date()) throw linkGone();

  const period = await db.period.findUnique({ where: { id: link.periodId } });
  const client = period ? await db.client.findUnique({ where: { id: period.clientId } }) : null;
  if (!period || !client) throw linkGone();
  // a month whose report went away (it can't, but just in case) looks like a dead link
  const data = await loadReport(period, client).catch((error: unknown) => {
    if (error instanceof HttpError && error.status === 409) throw linkGone();
    throw error;
  });
  const creator = await db.user.findUnique({ where: { id: link.createdById } });

  await db.shareLink.update({ where: { id: link.id }, data: { viewCount: { increment: 1 }, lastViewedAt: new Date() } });
  return buildClientView(data, { sharedBy: creator?.name ?? null, expiresAt: link.expiresAt });
};
