// GSTIN check: format, state code and the official check digit. Runs offline.
// A copy of backend/src/lib/gstin.ts (the source of truth), used for live
// feedback while typing. backend/tests/gstinParity.test.ts checks that both
// copies give the same answers, so edit them together.
//
// A GSTIN is 15 characters: 2-digit state code, 10-character PAN, entity
// number (1-9 or A-Z), the letter Z, and a check character.

// GST state and union-territory codes (CBIC list).
export const GST_STATES: Record<string, string> = {
  "01": "Jammu and Kashmir",
  "02": "Himachal Pradesh",
  "03": "Punjab",
  "04": "Chandigarh",
  "05": "Uttarakhand",
  "06": "Haryana",
  "07": "Delhi",
  "08": "Rajasthan",
  "09": "Uttar Pradesh",
  "10": "Bihar",
  "11": "Sikkim",
  "12": "Arunachal Pradesh",
  "13": "Nagaland",
  "14": "Manipur",
  "15": "Mizoram",
  "16": "Tripura",
  "17": "Meghalaya",
  "18": "Assam",
  "19": "West Bengal",
  "20": "Jharkhand",
  "21": "Odisha",
  "22": "Chhattisgarh",
  "23": "Madhya Pradesh",
  "24": "Gujarat",
  // 25 was Daman and Diu; merged into 26 in 2020, but older GSTINs still carry it
  "25": "Daman and Diu",
  "26": "Dadra and Nagar Haveli and Daman and Diu",
  "27": "Maharashtra",
  // 28 is Andhra Pradesh before 2014; the new code is 37
  "28": "Andhra Pradesh (old)",
  "29": "Karnataka",
  "30": "Goa",
  "31": "Lakshadweep",
  "32": "Kerala",
  "33": "Tamil Nadu",
  "34": "Puducherry",
  "35": "Andaman and Nicobar Islands",
  "36": "Telangana",
  "37": "Andhra Pradesh",
  "38": "Ladakh",
  "97": "Other Territory",
  "99": "Centre Jurisdiction",
};

export const GSTIN_LENGTH = 15;
const FORMAT = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const CHARSET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

export type GstinProblem = "length" | "format" | "state" | "checksum";

export type GstinResult =
  | { ok: true; gstin: string; stateCode: string; stateName: string; pan: string }
  | { ok: false; gstin: string; reason: GstinProblem; message: string };

// People paste GSTINs from PDFs and emails, with spaces and lower case.
export const normaliseGstin = (value: string) => value.replace(/\s+/g, "").toUpperCase();

// The official mod-36 check: each of the first 14 characters is worth 0-35,
// multiplied by 1 and 2 in turn; the product's quotient and remainder by 36
// are added up, and the check character makes the total a multiple of 36.
export const gstinCheckChar = (first14: string) => {
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const product = CHARSET.indexOf(first14[i]) * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(product / 36) + (product % 36);
  }
  return CHARSET[(36 - (sum % 36)) % 36];
};

export const checkGstin = (value: string): GstinResult => {
  const gstin = normaliseGstin(value);
  const fail = (reason: GstinProblem, message: string): GstinResult => ({ ok: false, gstin, reason, message });

  if (gstin.length !== GSTIN_LENGTH) {
    return fail("length", `A GSTIN has 15 characters. This one has ${gstin.length}.`);
  }
  if (!FORMAT.test(gstin)) {
    return fail("format", "This doesn't look like a GSTIN. Check it against the GST certificate.");
  }
  const stateCode = gstin.slice(0, 2);
  const stateName = GST_STATES[stateCode];
  if (!stateName) {
    return fail("state", `${stateCode} isn't a GST state code. Check the first two digits.`);
  }
  if (gstinCheckChar(gstin.slice(0, 14)) !== gstin[14]) {
    return fail("checksum", "The last character doesn't match the rest. Check for a typo.");
  }
  return { ok: true, gstin, stateCode, stateName, pan: gstin.slice(2, 12) };
};

// ---------- frontend only: the hint under the GSTIN field ----------

export type GstinHint =
  | { kind: "empty" }
  | { kind: "typing"; message: string } // still short, no mistake yet
  | { kind: "error"; message: string }
  | { kind: "valid"; message: string; stateName: string; pan: string };

// While the GSTIN is short, only complain about a mistake that is already
// certain (a bad character for its position or an unknown state). The length
// and check digit are judged once all 15 characters are in.
export const gstinHint = (value: string): GstinHint => {
  const gstin = normaliseGstin(value);
  if (gstin.length === 0) return { kind: "empty" };

  if (gstin.length < GSTIN_LENGTH) {
    const padded = gstin + "27AAPFU0939F1ZV".slice(gstin.length);
    const early = checkGstin(padded);
    if (!early.ok && (early.reason === "format" || (early.reason === "state" && gstin.length >= 2))) {
      return { kind: "error", message: early.message };
    }
    const left = GSTIN_LENGTH - gstin.length;
    return { kind: "typing", message: `${left} more character${left === 1 ? "" : "s"}` };
  }

  const result = checkGstin(gstin);
  if (!result.ok) return { kind: "error", message: result.message };
  return { kind: "valid", message: "Looks right.", stateName: result.stateName, pan: result.pan };
};
