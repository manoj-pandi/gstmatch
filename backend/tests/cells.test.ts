import { describe, expect, it } from "vitest";
import { formatPaise, headerKey, monthFromGstPeriod, paiseToDecimal, parseAmount, parseDate } from "../src/modules/uploads/parsers/cells.js";

describe("parseAmount", () => {
  it.each([
    ["1,23,456.50", 12_345_650],
    ["₹ 1,200", 120_000],
    ["Rs. 99.9", 9_990],
    ["INR 10", 1_000],
    ["(1,200.00)", -120_000],
    ["-450.25", -45_025],
    [" 1 234 ", 123_400],
    ["0.005", 1],
    ["12.345", 1_235],
    [1234.56, 123_456],
    [1.005, 101],
    [0.1 + 0.2, 30],
  ] as const)("reads %j as %i paise", (input, paise) => {
    expect(parseAmount(input)).toEqual({ ok: true, paise });
  });

  it.each([[""], [null], ["-"], ["   "]] as const)("treats %j as no value", (input) => {
    expect(parseAmount(input)).toBeNull();
  });

  it.each([["abc"], ["12.3.4"], ["1,2a"], [true], [Number.NaN]] as const)("rejects %j", (input) => {
    expect(parseAmount(input)).toEqual({ ok: false });
  });
});

describe("parseDate", () => {
  it.each([
    ["03/11/2026", "2026-11-03"],
    ["3-11-2026", "2026-11-03"],
    ["03.11.26", "2026-11-03"],
    ["2026-11-03", "2026-11-03"],
    ["2026-11-03T00:00:00", "2026-11-03"],
    ["03-Nov-2026", "2026-11-03"],
    ["3 November 26", "2026-11-03"],
    ["1-Sept-2026", "2026-09-01"],
    [46329, "2026-11-03"],
    ["46329", "2026-11-03"],
  ] as const)("reads %j", (input, iso) => {
    expect(parseDate(input)).toBe(iso);
  });

  it.each([["31/02/2026"], ["13/13/2026"], ["11/03/1999"], ["yesterday"], [""], [null], [0], ["03/Foo/2026"]] as const)(
    "rejects %j",
    (input) => {
      expect(parseDate(input)).toBeNull();
    },
  );
});

describe("helpers", () => {
  it("formats paise for Decimal columns and for people", () => {
    expect(paiseToDecimal(123_456)).toBe("1234.56");
    expect(paiseToDecimal(-5)).toBe("-0.05");
    expect(formatPaise(1_234_500)).toBe("₹12,345");
    expect(formatPaise(12_345)).toBe("₹123.45");
  });

  it("reads GST periods and header names", () => {
    expect(monthFromGstPeriod("112026")).toBe("2026-11");
    expect(monthFromGstPeriod("132026")).toBeNull();
    expect(headerKey("Taxable Value (₹)")).toBe("taxablevalue");
  });
});
