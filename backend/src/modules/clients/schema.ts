import { z } from "zod";
import { checkGstin } from "../../lib/gstin.js";

// Same rules as frontend/src/lib/schemas/clients.ts. Checked again here because
// anything coming from a browser can't be trusted.

export const MAX_CLIENTS_PER_ACCOUNTANT = 500;

// Where the client's latest month stands (the switcher's status pill).
export const CLIENT_STATUSES = ["Not started", "Files uploaded", "Matching", "Report ready", "Failed"] as const;
export type ClientStatus = (typeof CLIENT_STATUSES)[number];

// What the API sends about a client.
export type PublicClient = {
  id: string;
  name: string;
  gstin: string;
  stateCode: string;
  stateName: string;
  pan: string;
  status: ClientStatus;
  createdAt: string;
};

const name = z
  .string({ error: "Enter the business name" })
  .trim()
  .min(2, "Use at least 2 characters for the business name")
  .max(120, "Use at most 120 characters for the business name");

// Normalises (spaces, lower case) and checks format, state and check digit.
// The parsed value is the clean, uppercase GSTIN.
const gstin = z.string({ error: "Enter the GSTIN" }).transform((value, ctx) => {
  const result = checkGstin(value);
  if (!result.ok) {
    ctx.addIssue({ code: "custom", message: result.message });
    return z.NEVER;
  }
  return result.gstin;
});

export const createClientSchema = z.object({ name, gstin });

// "You can change these later": either field, at least one of them
export const updateClientSchema = z
  .object({ name: name.optional(), gstin: gstin.optional() })
  .refine((body) => body.name !== undefined || body.gstin !== undefined, "Send a new name or GSTIN");

export const currentClientSchema = z.object({
  clientId: z.string({ error: "Pick a client" }),
});

// ?q= search text. Anything odd (an array, a long string) is simply cut down.
export const listQuerySchema = z.object({
  q: z
    .string()
    .trim()
    .max(120)
    .optional()
    .catch(undefined),
});

export type CreateClientInput = z.infer<typeof createClientSchema>;
export type UpdateClientInput = z.infer<typeof updateClientSchema>;
