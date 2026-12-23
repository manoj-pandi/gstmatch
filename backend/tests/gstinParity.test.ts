import { describe, expect, it } from "vitest";
// The frontend keeps its own copy for live feedback; both must agree.
import * as front from "../../frontend/src/lib/gstin.js";
import * as back from "../src/lib/gstin.js";

const CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const pick = (from: string, n: number) => Array.from({ length: n }, () => from[Math.floor(Math.random() * from.length)]).join("");

// Mostly GSTIN-shaped strings, so the state and check-digit paths get exercised
// too, not just "bad format". About 1 in 3 gets its real check digit.
const randomGstin = () => {
  const state = Math.random() < 0.8 ? pick("0123", 1) + pick("0123456789", 1) : pick("0123456789", 2);
  const body = state + pick("ABCDEFGHIJKLMNOPQRSTUVWXYZ", 5) + pick("0123456789", 4) + pick("ABCDEFGHIJKLMNOPQRSTUVWXYZ", 1) + pick(CHARS.slice(1), 1) + "Z";
  const check = Math.random() < 0.33 ? back.gstinCheckChar(body) : pick(CHARS, 1);
  const gstin = body + check;
  const roll = Math.random();
  // 10% too short, 10% with one character swapped for any other (often a bad format)
  if (roll < 0.1) return gstin.slice(0, 10 + Math.floor(Math.random() * 5));
  if (roll < 0.2) {
    const at = Math.floor(Math.random() * 15);
    return gstin.slice(0, at) + pick(CHARS, 1) + gstin.slice(at + 1);
  }
  return gstin;
};

describe("frontend and backend GSTIN copies", () => {
  it("have the same state list", () => {
    expect(front.GST_STATES).toEqual(back.GST_STATES);
  });

  it("agree on a fixed table", () => {
    for (const gstin of ["27AAPFU0939F1ZV", "27aapfu0939f1zw", "40AAPFU0939F1ZV", "27AAPF00939F1ZV", "", " 29AAGCB7383J1Z4 "]) {
      expect(front.checkGstin(gstin)).toEqual(back.checkGstin(gstin));
    }
  });

  it("agree on 5,000 random GSTIN-like strings", () => {
    const outcomes = new Set<string>();
    for (let i = 0; i < 5_000; i++) {
      const gstin = randomGstin();
      const result = back.checkGstin(gstin);
      expect(front.checkGstin(gstin)).toEqual(result);
      outcomes.add(result.ok ? "ok" : result.reason);
    }
    // the generator really reached every branch
    expect([...outcomes].sort()).toEqual(["checksum", "format", "length", "ok", "state"]);
  });
});

describe("gstinHint (frontend, while typing)", () => {
  it.each([
    ["", "empty", undefined],
    ["27AAP", "typing", "10 more characters"],
    ["27AAPFU0939F1Z", "typing", "1 more character"],
    ["40", "error", "40 isn't a GST state code. Check the first two digits."],
    ["27AA1", "error", "This doesn't look like a GSTIN. Check it against the GST certificate."],
    ["27AAPFU0939F1ZW", "error", "The last character doesn't match the rest. Check for a typo."],
    ["27aapfu0939f1zv", "valid", "Looks right."],
  ])("%j → %s", (value, kind, message) => {
    const hint = front.gstinHint(value);
    expect(hint.kind).toBe(kind);
    if (message) expect("message" in hint && hint.message).toBe(message);
  });

  it("gives the state and PAN once valid", () => {
    expect(front.gstinHint("27AAPFU0939F1ZV")).toEqual({
      kind: "valid",
      message: "Looks right.",
      stateName: "Maharashtra",
      pan: "AAPFU0939F",
    });
  });
});
