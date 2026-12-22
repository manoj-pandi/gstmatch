import { Router } from "express";
import { authRateLimit, loginEmailRateLimit } from "../../middleware/rateLimit.js";
import { requireAuth } from "../../middleware/requireAuth.js";
import {
  forgotPasswordHandler,
  googleCallbackHandler,
  googleStartHandler,
  loginHandler,
  logoutHandler,
  meHandler,
  resetPasswordHandler,
  signupHandler,
} from "./controller.js";

export const authRoutes = Router();

authRoutes.post("/signup", authRateLimit, signupHandler);
authRoutes.post("/login", authRateLimit, loginEmailRateLimit, loginHandler);
authRoutes.post("/logout", logoutHandler);
authRoutes.get("/me", requireAuth, meHandler);
authRoutes.post("/forgot-password", authRateLimit, forgotPasswordHandler);
authRoutes.post("/reset-password", authRateLimit, resetPasswordHandler);
authRoutes.get("/google", authRateLimit, googleStartHandler);
authRoutes.get("/google/callback", authRateLimit, googleCallbackHandler);
