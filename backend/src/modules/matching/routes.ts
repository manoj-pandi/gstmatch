import { Router } from "express";
import { requireAuth } from "../../middleware/requireAuth.js";
import { getMatchHandler, listResultsHandler, startMatchHandler } from "./controller.js";

// /api/periods/:id/match and /api/periods/:id/results
// Every route needs a login and only sees the user's own months.
export const matchingRoutes = Router();
matchingRoutes.use(requireAuth);
matchingRoutes.post("/:id/match", startMatchHandler);
matchingRoutes.get("/:id/match", getMatchHandler);
matchingRoutes.get("/:id/results", listResultsHandler);
