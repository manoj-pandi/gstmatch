import type { Request, RequestHandler } from "express";
import { HttpError } from "../../lib/httpError.js";
import { parseBody } from "../../lib/validate.js";
import type { PublicUser } from "../auth/schema.js";
import { resultsQuerySchema } from "../matching/schema.js";
import { prepareReportExcel, writeReportWorkbook } from "./excel.js";
import { clientViewFor, listReports, listResults, supplierMessagesFor } from "./service.js";
import { createShare, getShare, readShared, revokeShare } from "./share.js";

// requireAuth runs first on every route here except the public share link
const userOf = (req: Request): PublicUser => {
  if (!req.user) throw new HttpError(401, "Please log in to continue.");
  return req.user;
};

const param = (req: Request, name: string) => String(req.params[name]);

export const listResultsHandler: RequestHandler = async (req, res) => {
  const query = parseBody(resultsQuerySchema, req.query);
  res.json(await listResults(userOf(req).id, param(req, "id"), query));
};

export const supplierMessagesHandler: RequestHandler = async (req, res) => {
  res.json(await supplierMessagesFor(userOf(req).id, param(req, "id")));
};

export const clientViewHandler: RequestHandler = async (req, res) => {
  res.json({ view: await clientViewFor(userOf(req).id, param(req, "id")) });
};

export const excelHandler: RequestHandler = async (req, res) => {
  const { data, rows, fileName } = await prepareReportExcel(userOf(req).id, param(req, "id"));
  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", `attachment; filename="${fileName}"`);
  res.setHeader("Cache-Control", "no-store");
  await writeReportWorkbook(data, rows, res);
};

export const createShareHandler: RequestHandler = async (req, res) => {
  res.status(201).json(await createShare(userOf(req).id, param(req, "id")));
};

export const getShareHandler: RequestHandler = async (req, res) => {
  res.json({ share: await getShare(userOf(req).id, param(req, "id")) });
};

export const revokeShareHandler: RequestHandler = async (req, res) => {
  await revokeShare(userOf(req).id, param(req, "id"));
  res.status(204).end();
};

export const listReportsHandler: RequestHandler = async (req, res) => {
  res.json(await listReports(userOf(req).id, param(req, "clientId")));
};

// PUBLIC. Never cached, never indexed, and the page's address isn't passed on to other sites.
export const readSharedHandler: RequestHandler = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.json({ view: await readShared(param(req, "token")) });
};
