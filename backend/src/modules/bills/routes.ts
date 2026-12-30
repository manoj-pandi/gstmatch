import { Router } from "express";
import { uploadRateLimit } from "../../middleware/rateLimit.js";
import { receiveFile } from "../../middleware/receiveFile.js";
import { requireAuth } from "../../middleware/requireAuth.js";
import { ackAiDemoHandler, billFileHandler, confirmBillHandler, rejectBillHandler, reviewHandler, reviewMonthHandler, uploadBillHandler } from "./controller.js";

// AI bill reading (Module 6). Login needed everywhere; only the user's own
// clients' bills (anyone else's answers 404).

// /api/periods/:id/...
export const periodBillRoutes = Router();
periodBillRoutes.use(requireAuth);
periodBillRoutes.post("/:id/bills", uploadRateLimit, receiveFile, uploadBillHandler);
periodBillRoutes.get("/:id/review", reviewHandler);

// /api/bills/:id/...
export const billRoutes = Router();
billRoutes.use(requireAuth);
billRoutes.get("/:id/file", billFileHandler);
billRoutes.post("/:id/confirm", confirmBillHandler);
billRoutes.post("/:id/reject", rejectBillHandler);

// /api/me/ai-demo: "I'll upload sample bills only"
export const aiDemoRoutes = Router();
aiDemoRoutes.use(requireAuth);
aiDemoRoutes.post("/", ackAiDemoHandler);

// /api/clients/:clientId/review-month: where "Review bills" in the sidebar goes
export const clientReviewRoutes = Router({ mergeParams: true });
clientReviewRoutes.use(requireAuth);
clientReviewRoutes.get("/", reviewMonthHandler);
