import { Router } from "express";
import { requireAuth } from "../../middleware/requireAuth.js";
import { getMatchHandler, startMatchHandler } from "./controller.js";

// /api/periods/:id/match (the results are in the reports module)
// Every route needs a login and only sees the user's own months.
export const matchingRoutes = Router();
matchingRoutes.use(requireAuth);
matchingRoutes.post("/:id/match", startMatchHandler);
matchingRoutes.get("/:id/match", getMatchHandler);
