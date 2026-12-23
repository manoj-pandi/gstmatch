import { Router } from "express";
import { clientCreateRateLimit } from "../../middleware/rateLimit.js";
import { requireAuth } from "../../middleware/requireAuth.js";
import {
  createClientHandler,
  getClientHandler,
  listClientsHandler,
  setCurrentClientHandler,
  updateClientHandler,
} from "./controller.js";

// /api/clients: every route needs a login and only sees the user's own clients.
export const clientRoutes = Router();
clientRoutes.use(requireAuth);
clientRoutes.get("/", listClientsHandler);
clientRoutes.post("/", clientCreateRateLimit, createClientHandler);
clientRoutes.get("/:id", getClientHandler);
clientRoutes.patch("/:id", updateClientHandler);

// /api/me: settings of the logged-in user that belong to this module
export const meRoutes = Router();
meRoutes.use(requireAuth);
meRoutes.put("/current-client", setCurrentClientHandler);
