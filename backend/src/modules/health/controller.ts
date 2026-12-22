import type { RequestHandler } from "express";
import { getHealth } from "./service.js";

export const healthHandler: RequestHandler = async (_req, res) => {
  // never cache: each call must really check the database
  res.set("Cache-Control", "no-store");
  res.json(await getHealth());
};
