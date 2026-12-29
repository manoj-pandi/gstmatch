import { Router } from "express";
import { shareReadRateLimit } from "../../middleware/rateLimit.js";
import { requireAuth } from "../../middleware/requireAuth.js";
import {
  clientViewHandler,
  createShareHandler,
  excelHandler,
  getShareHandler,
  listReportsHandler,
  listResultsHandler,
  readSharedHandler,
  revokeShareHandler,
  supplierMessagesHandler,
} from "./controller.js";

// /api/periods/:id/...: one month's report. Login needed, own months only.
export const reportRoutes = Router();
reportRoutes.use(requireAuth);
reportRoutes.get("/:id/results", listResultsHandler);
reportRoutes.get("/:id/supplier-messages", supplierMessagesHandler);
reportRoutes.get("/:id/client-view", clientViewHandler);
reportRoutes.get("/:id/report.xlsx", excelHandler);
reportRoutes.get("/:id/share", getShareHandler);
reportRoutes.post("/:id/share", createShareHandler);
reportRoutes.delete("/:id/share", revokeShareHandler);

// /api/clients/:clientId/reports: every month of one client
export const clientReportRoutes = Router({ mergeParams: true });
clientReportRoutes.use(requireAuth);
clientReportRoutes.get("/", listReportsHandler);

// /api/share/:token: PUBLIC and read-only, for the business owner
export const shareRoutes = Router();
shareRoutes.get("/:token", shareReadRateLimit, readSharedHandler);
