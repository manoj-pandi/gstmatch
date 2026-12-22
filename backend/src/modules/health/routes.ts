import { Router } from "express";
import { healthHandler } from "./controller.js";

export const healthRoutes = Router();

healthRoutes.get("/", healthHandler);
