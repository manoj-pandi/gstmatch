import { Router } from "express";
import { uploadRateLimit } from "../../middleware/rateLimit.js";
import { receiveFile } from "../../middleware/receiveFile.js";
import { requireAuth } from "../../middleware/requireAuth.js";
import {
  confirmMappingHandler,
  deleteSourceFileHandler,
  getPeriodHandler,
  getPurchaseFileHandler,
  listPeriodsHandler,
  openPeriodHandler,
  uploadGstr2bHandler,
  uploadPurchaseFileHandler,
} from "./controller.js";

// Every route needs a login and only sees the user's own clients' data.
// requireAuth runs before receiveFile, so nobody can make us read a file
// without logging in first.

// /api/clients/:clientId/periods
export const clientPeriodRoutes = Router({ mergeParams: true });
clientPeriodRoutes.use(requireAuth);
clientPeriodRoutes.get("/", listPeriodsHandler);
clientPeriodRoutes.post("/", openPeriodHandler);

// /api/periods
export const periodRoutes = Router();
periodRoutes.use(requireAuth);
periodRoutes.get("/:id", getPeriodHandler);
periodRoutes.post("/:id/gstr2b", uploadRateLimit, receiveFile, uploadGstr2bHandler);
periodRoutes.post("/:id/purchase-files", uploadRateLimit, receiveFile, uploadPurchaseFileHandler);

// /api/purchase-files
export const purchaseFileRoutes = Router();
purchaseFileRoutes.use(requireAuth);
purchaseFileRoutes.get("/:id", getPurchaseFileHandler);
purchaseFileRoutes.post("/:id/mapping", confirmMappingHandler);

// /api/source-files
export const sourceFileRoutes = Router();
sourceFileRoutes.use(requireAuth);
sourceFileRoutes.delete("/:id", deleteSourceFileHandler);
