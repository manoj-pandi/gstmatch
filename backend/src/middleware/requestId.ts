import { randomUUID } from "node:crypto";
import type { RequestHandler } from "express";

// A short id for every request, sent back as X-Request-Id and printed with
// server errors, so a user's "it failed" can be matched to the right log line.
// An id from upstream (Render's proxy) is reused only if it looks safe to log.
const SAFE_ID = /^[\w-]{1,100}$/;

export const requestId: RequestHandler = (req, res, next) => {
  const incoming = req.get("x-request-id");
  req.id = incoming && SAFE_ID.test(incoming) ? incoming : randomUUID();
  res.set("X-Request-Id", req.id);
  next();
};
