import type { Request, RequestHandler } from "express";
import { z } from "zod";
import { HttpError } from "../../lib/httpError.js";
import { parseBody } from "../../lib/validate.js";
import type { PublicUser } from "../auth/schema.js";
import { acknowledgeAiDemo, confirmBill, getBillFile, getReview, latestMonthToReview, rejectBill, uploadBill } from "./service.js";

// requireAuth runs first on every route here, so the user is always set
const userOf = (req: Request): PublicUser => {
  if (!req.user) throw new HttpError(401, "Please log in to continue.");
  return req.user;
};

const param = (req: Request, name: string) => String(req.params[name]);

const ackSchema = z.object({ agree: z.literal(true, { error: "Tick the box to confirm you'll upload sample bills only." }) });

export const uploadBillHandler: RequestHandler = async (req, res) => {
  if (!req.file) throw new HttpError(400, "Choose a file to upload.");
  res.status(201).json({ period: await uploadBill(userOf(req), param(req, "id"), req.file) });
};

export const reviewHandler: RequestHandler = async (req, res) => {
  res.json({ review: await getReview(userOf(req).id, param(req, "id")) });
};

export const billFileHandler: RequestHandler = async (req, res) => {
  const { data, mimeType } = await getBillFile(userOf(req).id, param(req, "id"));
  res.setHeader("Content-Type", mimeType);
  // a bill is private and short-lived: never cached, never offered to other sites
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Disposition", "inline");
  res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  res.send(data);
};

export const confirmBillHandler: RequestHandler = async (req, res) => {
  res.json({ review: await confirmBill(userOf(req), param(req, "id"), req.body) });
};

export const rejectBillHandler: RequestHandler = async (req, res) => {
  res.json({ review: await rejectBill(userOf(req), param(req, "id")) });
};

export const ackAiDemoHandler: RequestHandler = async (req, res) => {
  parseBody(ackSchema, req.body);
  res.json(await acknowledgeAiDemo(userOf(req).id));
};

export const reviewMonthHandler: RequestHandler = async (req, res) => {
  res.json({ month: await latestMonthToReview(userOf(req).id, param(req, "clientId")) });
};
