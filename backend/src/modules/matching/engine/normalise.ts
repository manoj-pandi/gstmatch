import { checkGstin } from "../../../lib/gstin.js";

// How two invoice numbers are compared. The original text is always kept and
// shown; these copies are only for comparing.

// Separators people use inside invoice numbers.
const SEPARATORS = /[\s/\-._\\]+/g;

// "inv/2026 - 001 " -> "INV2026001"
export const normaliseInvoiceNo = (raw: string) => raw.trim().toUpperCase().replace(SEPARATORS, "");

// Leading zeros dropped from each group of digits, so "INV/2026/0098" and
// "INV-2026-98" agree: "0098" -> "98", but "0" stays "0".
// The groups are what the separators split, plus digit runs inside letters.
export const looseInvoiceNo = (raw: string) =>
  raw
    .trim()
    .toUpperCase()
    .split(SEPARATORS)
    .map((group) => group.replace(/\d+/g, (digits) => digits.replace(/^0+(?=\d)/, "")))
    .join("");

// Characters 3–12 of a GSTIN are the business's PAN: one business can have a
// GSTIN in each state, all with the same PAN.
export const panOf = (gstin: string | null) => (gstin && gstin.length === 15 ? gstin.slice(2, 12) : null);

// A real GSTIN (shape, state code and check digit), same rule as everywhere else.
export const isValidGstin = (gstin: string | null): gstin is string => Boolean(gstin) && checkGstin(gstin as string).ok;
