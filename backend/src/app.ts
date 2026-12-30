import express from "express";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { errorHandler, notFound } from "./middleware/errorHandler.js";
import { apiRateLimit } from "./middleware/rateLimit.js";
import { requestId } from "./middleware/requestId.js";
import { authRoutes } from "./modules/auth/routes.js";
import { aiDemoRoutes, billRoutes, clientReviewRoutes, periodBillRoutes } from "./modules/bills/routes.js";
import { clientRoutes, meRoutes } from "./modules/clients/routes.js";
import { healthRoutes } from "./modules/health/routes.js";
import { matchingRoutes } from "./modules/matching/routes.js";
import { clientReportRoutes, reportRoutes, shareRoutes } from "./modules/reports/routes.js";
import { clientPeriodRoutes, periodRoutes, purchaseFileRoutes, sourceFileRoutes } from "./modules/uploads/routes.js";

// Builds the Express app without starting it, so tests can call it directly.
export const app = express();

// Render puts one proxy in front of the app. Trusting exactly one hop makes
// req.ip the caller's address (used by the rate limit) without letting anyone
// fake it with their own X-Forwarded-For header.
app.set("trust proxy", 1);

app.use(requestId);
app.use(helmet());
app.use(apiRateLimit);
app.use(cookieParser());
// JSON bodies are small forms. File uploads use multer instead (middleware/receiveFile.ts).
app.use(express.json({ limit: "100kb" }));

app.use("/api/health", healthRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/clients/:clientId/periods", clientPeriodRoutes);
app.use("/api/clients/:clientId/reports", clientReportRoutes);
app.use("/api/clients/:clientId/review-month", clientReviewRoutes);
app.use("/api/clients", clientRoutes);
app.use("/api/me/ai-demo", aiDemoRoutes);
app.use("/api/me", meRoutes);
app.use("/api/periods", periodRoutes);
app.use("/api/periods", matchingRoutes);
app.use("/api/periods", reportRoutes);
app.use("/api/periods", periodBillRoutes);
app.use("/api/bills", billRoutes);
app.use("/api/purchase-files", purchaseFileRoutes);
app.use("/api/source-files", sourceFileRoutes);
// public: the view-only share link (no login)
app.use("/api/share", shareRoutes);

// these two must stay last
app.use(notFound);
app.use(errorHandler);
