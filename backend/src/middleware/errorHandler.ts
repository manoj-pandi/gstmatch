import type { ErrorRequestHandler, RequestHandler } from "express";
import { DB_UNAVAILABLE_MESSAGE, isDbUnavailable } from "../lib/dbErrors.js";
import { HttpError } from "../lib/httpError.js";

// Any URL that no route answered.
export const notFound: RequestHandler = (req, _res, next) => {
  next(new HttpError(404, `Not found: ${req.method} ${req.path}`));
};

// Errors from express.json() carry a status and a type, e.g. bad JSON (400)
// or a body over the size limit (413).
type BodyParserError = Error & { status?: number; type?: string };

const FRIENDLY_MESSAGES: Record<string, string> = {
  "entity.parse.failed": "The request body isn't valid JSON.",
  "entity.too.large": "The request is too large.",
};

const toStatusAndMessage = (error: unknown): { status: number; message: string } => {
  if (error instanceof HttpError) return { status: error.status, message: error.message };

  const bodyError = error as BodyParserError;
  if (bodyError?.type && bodyError.status && bodyError.status < 500) {
    return { status: bodyError.status, message: FRIENDLY_MESSAGES[bodyError.type] ?? bodyError.message };
  }

  // The database is out of reach (slow network, paused project): worth a retry.
  if (isDbUnavailable(error)) return { status: 503, message: DB_UNAVAILABLE_MESSAGE };

  // Anything else is a bug. Its real message can hold internals (SQL, Prisma
  // call sites, file paths), so even while developing the user gets a general
  // one; the details are in the server log.
  return { status: 500, message: "Something went wrong on our side. Please try again." };
};

// The one place errors become responses. Always { error: "message" }, which is
// what frontend/src/lib/api.ts reads, plus `details` when an HttpError has them.
// Stack traces go to the log, never the reply.
export const errorHandler: ErrorRequestHandler = (error, req, res, next) => {
  // the response already started streaming; let Express close the connection
  if (res.headersSent) return next(error);

  const { status, message } = toStatusAndMessage(error);
  if (status >= 500) console.error(`[${req.id}] ${req.method} ${req.originalUrl}`, error);

  const details = error instanceof HttpError ? error.details : undefined;
  res.status(status).json(details ? { error: message, details } : { error: message });
};
