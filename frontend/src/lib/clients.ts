import { z } from "zod";
import { normaliseGstin } from "./gstin";

// A client as GET /api/clients sends it (see docs/api-plan.md, Module 2).
// status: where the client's latest month stands (Module 4).
export type ClientStatus = "Not started" | "Files uploaded" | "Matching" | "Report ready" | "Failed";

export type Client = {
  id: string;
  name: string;
  gstin: string;
  stateCode: string;
  stateName: string;
  pan: string;
  status: ClientStatus;
  createdAt: string;
};

// Same rule as backend/src/modules/clients/schema.ts
export const clientNameSchema = z
  .string()
  .trim()
  .min(2, "Use at least 2 characters for the business name")
  .max(120, "Use at most 120 characters for the business name");

// Pill colours per status (ClientSwitcher design).
export const STATUS_PILL: Record<ClientStatus, string> = {
  "Not started": "bg-[#F2F4F7] text-[#475467]",
  "Files uploaded": "bg-brand-tint text-brand-hover",
  Matching: "bg-warn-bg text-[#B54708]",
  "Report ready": "bg-ok-bg text-ok",
  Failed: "bg-bad-bg text-bad",
};

// "Sri Murugan Hardware" -> "SM". Words that don't start with a letter
// ("& Sons", "(Demo)") are skipped.
export const clientInitials = (name: string) =>
  name
    .split(/\s+/)
    .filter((word) => /^[A-Za-z]/.test(word))
    .slice(0, 2)
    .map((word) => word[0].toUpperCase())
    .join("") || "?";

// The switcher's search: part of the name (any case) or of the GSTIN.
export const clientMatches = (client: Client, query: string) => {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const gstinPart = normaliseGstin(query);
  return client.name.toLowerCase().includes(q) || (gstinPart !== "" && client.gstin.includes(gstinPart));
};

// GST returns are filed for the month that just ended: in December you
// reconcile November. "November"
export const previousMonthName = (today = new Date()) =>
  new Date(today.getFullYear(), today.getMonth() - 1, 1).toLocaleString("en-IN", { month: "long" });

// Where "Upload November's files →" goes for a client.
export const uploadHref = (clientId: string) => `/reconciliations/new?client=${encodeURIComponent(clientId)}`;
