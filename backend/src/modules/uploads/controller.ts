import type { Request, RequestHandler } from "express";
import { HttpError } from "../../lib/httpError.js";
import { parseBody } from "../../lib/validate.js";
import type { PublicUser } from "../auth/schema.js";
import { confirmMappingSchema, createPeriodSchema } from "./schema.js";
import {
  confirmPurchaseMapping,
  deleteSourceFile,
  getPeriodSummary,
  getStagedPurchaseFile,
  listPeriods,
  openPeriod,
  uploadGstr2b,
  uploadPurchaseFile,
  type UploadedFile,
} from "./service.js";

// requireAuth runs first on every route here, so the user is always set
const userOf = (req: Request): PublicUser => {
  if (!req.user) throw new HttpError(401, "Please log in to continue.");
  return req.user;
};

const param = (req: Request, name: string) => String(req.params[name]);

// set by middleware/receiveFile.ts, which answers 400 when there's no file
const fileOf = (req: Request): UploadedFile => {
  if (!req.file) throw new HttpError(400, "Choose a file to upload.");
  return req.file;
};

export const openPeriodHandler: RequestHandler = async (req, res) => {
  const { month } = parseBody(createPeriodSchema, req.body);
  const { period, created } = await openPeriod(userOf(req).id, param(req, "clientId"), month);
  const summary = await getPeriodSummary(userOf(req).id, period.id);
  res.status(created ? 201 : 200).json({ period: summary });
};

export const listPeriodsHandler: RequestHandler = async (req, res) => {
  res.json({ periods: await listPeriods(userOf(req).id, param(req, "clientId")) });
};

export const getPeriodHandler: RequestHandler = async (req, res) => {
  res.json({ period: await getPeriodSummary(userOf(req).id, param(req, "id")) });
};

export const uploadGstr2bHandler: RequestHandler = async (req, res) => {
  res.json({ period: await uploadGstr2b(userOf(req), param(req, "id"), fileOf(req)) });
};

export const uploadPurchaseFileHandler: RequestHandler = async (req, res) => {
  res.status(201).json(await uploadPurchaseFile(userOf(req), param(req, "id"), fileOf(req)));
};

export const getPurchaseFileHandler: RequestHandler = async (req, res) => {
  res.json(await getStagedPurchaseFile(userOf(req).id, param(req, "id")));
};

export const confirmMappingHandler: RequestHandler = async (req, res) => {
  const { mapping } = parseBody(confirmMappingSchema, req.body);
  res.json(await confirmPurchaseMapping(userOf(req), param(req, "id"), mapping));
};

export const deleteSourceFileHandler: RequestHandler = async (req, res) => {
  res.json({ period: await deleteSourceFile(userOf(req).id, param(req, "id")) });
};
