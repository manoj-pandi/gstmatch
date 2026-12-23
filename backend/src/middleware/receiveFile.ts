import type { RequestHandler } from "express";
import multer from "multer";
import { HttpError } from "../lib/httpError.js";
import { MAX_UPLOAD_BYTES, MAX_UPLOAD_MB } from "../modules/uploads/schema.js";

// Receives one uploaded file into memory (never onto disk), as req.file.
// The parsers read it from there; it's gone when the request ends.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 5, parts: 6, fieldNameSize: 100 },
  // file names like "खरीद.xlsx" arrive as UTF-8
  defParamCharset: "utf8",
}).single("file");

const MULTER_MESSAGES: Record<string, [number, string]> = {
  LIMIT_FILE_SIZE: [413, `This file is over ${MAX_UPLOAD_MB} MB. Export a smaller file or split it into parts.`],
  LIMIT_FILE_COUNT: [400, "Upload one file at a time."],
  LIMIT_UNEXPECTED_FILE: [400, "Upload one file at a time."],
};

export const receiveFile: RequestHandler = (req, res, next) => {
  upload(req, res, (error: unknown) => {
    if (!error) {
      if (!req.file) return next(new HttpError(400, "Choose a file to upload."));
      return next();
    }
    if (error instanceof multer.MulterError) {
      const [status, message] = MULTER_MESSAGES[error.code] ?? [400, "The upload didn't arrive in one piece. Please try again."];
      return next(new HttpError(status, message));
    }
    // a broken multipart body (connection cut halfway, etc.)
    next(new HttpError(400, "The upload didn't arrive in one piece. Please try again."));
  });
};
