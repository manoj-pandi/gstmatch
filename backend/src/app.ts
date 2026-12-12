import express from "express";
import helmet from "helmet";
import cookieParser from "cookie-parser";

// build the Express app (no listen here, so tests can use it directly)
export const app = express();

// security headers, cookie reading and JSON bodies
app.use(helmet());
app.use(cookieParser());
app.use(express.json());

// quick check that the API is alive
app.get("/api/health", (req, res) => {
  res.json({ ok: true });
});