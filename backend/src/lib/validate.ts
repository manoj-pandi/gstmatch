import type { z } from "zod";
import { HttpError } from "./httpError.js";

// Check a request body against a Zod schema. Bad input becomes a 400 with the
// first problem's message, which the frontend shows as is.
export const parseBody = <T>(schema: z.ZodType<T>, body: unknown): T => {
  const result = schema.safeParse(body);
  if (!result.success) {
    throw new HttpError(400, result.error.issues[0]?.message ?? "Please check the form and try again.");
  }
  return result.data;
};
