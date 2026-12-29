import type { Request, RequestHandler } from "express";
import { HttpError } from "../../lib/httpError.js";
import type { PublicUser } from "../auth/schema.js";
import { getMatchStatus, startMatch } from "./service.js";

// requireAuth runs first on every route here, so the user is always set
const userOf = (req: Request): PublicUser => {
  if (!req.user) throw new HttpError(401, "Please log in to continue.");
  return req.user;
};

const param = (req: Request, name: string) => String(req.params[name]);

// 202: the run is queued (or was already going) and finishes in the background
export const startMatchHandler: RequestHandler = async (req, res) => {
  const { status } = await startMatch(userOf(req).id, param(req, "id"));
  res.status(202).json({ match: status });
};

export const getMatchHandler: RequestHandler = async (req, res) => {
  res.json({ match: await getMatchStatus(userOf(req).id, param(req, "id")) });
};
