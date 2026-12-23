import { describe, expect, it } from "vitest";
import { checkGstin, GST_STATES, gstinCheckChar, normaliseGstin } from "../src/lib/gstin.js";

// 27AAPFU0939F1ZV is the sample GSTIN printed in GST guides. The others have a
// check digit computed with the official algorithm (frontend/src/lib/gstin.ts
// lists the same cases, so both copies are checked against one table).
const VALID = [
  ["27AAPFU0939F1ZV", "27", "Maharashtra", "AAPFU0939F"],
  ["29AAGCB7383J1Z4", "29", "Karnataka", "AAGCB7383J"],
  ["07AAACR5055K1Z9", "07", "Delhi", "AAACR5055K"],
  ["33ABCDE1234F1Z7", "33", "Tamil Nadu", "ABCDE1234F"],
  ["24AAACC1206D2ZL", "24", "Gujarat", "AAACC1206D"],
  ["97ABCDE1234F1ZT", "97", "Other Territory", "ABCDE1234F"],
  ["99ABCDE1234F1ZP", "99", "Centre Jurisdiction", "ABCDE1234F"],
] as const;

describe("checkGstin", () => {
  it.each(VALID)("accepts %s", (gstin, stateCode, stateName, pan) => {
    expect(checkGstin(gstin)).toEqual({ ok: true, gstin, stateCode, stateName, pan });
  });

  it("normalises lower case and spaces before checking", () => {
    expect(normaliseGstin(" 27aapfu 0939 f1zv ")).toBe("27AAPFU0939F1ZV");
    expect(checkGstin(" 27aapfu 0939 f1zv ")).toMatchObject({ ok: true, gstin: "27AAPFU0939F1ZV" });
  });

  it("rejects a wrong check digit", () => {
    const result = checkGstin("27AAPFU0939F1ZW");
    expect(result).toMatchObject({ ok: false, reason: "checksum" });
    expect(!result.ok && result.message).toMatch(/last character/);
  });

  it("catches a single typo anywhere in the first 14 characters", () => {
    // swapping one character changes the expected check digit
    expect(checkGstin("27AAPFU0938F1ZV")).toMatchObject({ ok: false, reason: "checksum" });
    expect(checkGstin("29AAPFU0939F1ZV")).toMatchObject({ ok: false, reason: "checksum" });
  });

  it.each(["00", "39", "40", "96", "98"])("rejects unknown state code %s", (code) => {
    const gstin = `${code}AAPFU0939F1Z`;
    expect(checkGstin(gstin + gstinCheckChar(gstin))).toMatchObject({ ok: false, reason: "state" });
  });

  it.each([
    ["27AAPFU0939F1Z", "length"],
    ["27AAPFU0939F1ZVX", "length"],
    ["", "length"],
    ["27AAPF00939F1ZV", "format"], // a digit where the PAN needs a letter
    ["27AAPFU0939F1YV", "format"], // 14th character must be Z
    ["27AAPFU0939F0ZV", "format"], // entity number can't be 0
    ["2AAAPFU0939F1ZV", "format"],
  ])("rejects %j (%s)", (gstin, reason) => {
    expect(checkGstin(gstin)).toMatchObject({ ok: false, reason });
  });

  it("knows every state code, including 97 and 99", () => {
    expect(Object.keys(GST_STATES)).toHaveLength(40);
    expect(GST_STATES["38"]).toBe("Ladakh");
    expect(GST_STATES["37"]).toBe("Andhra Pradesh");
  });
});
