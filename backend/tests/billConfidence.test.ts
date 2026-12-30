import { describe, expect, it } from "vitest";
import { assessBill } from "../src/modules/bills/confidence.js";
import { aiAnswerSchema } from "../src/modules/bills/schema.js";

// One test per confidence rule. Pure functions: no database, no AI.

type Raw = { value: string | null; seen?: string | null; unclear?: boolean; why?: string | null };
const MAHARASHTRA_CLIENT = { month: "2026-11", clientGstin: "27AAPFU0939F1ZV" };

const f = (value: string | null, extra: Omit<Raw, "value"> = {}) => ({ value, seen: extra.seen ?? value, unclear: extra.unclear ?? false, why: extra.why ?? null });

// a clean bill from a Maharashtra supplier to a Maharashtra client
const answer = (fields: Record<string, ReturnType<typeof f>> = {}) =>
  aiAnswerSchema.parse({
    isBill: true,
    fields: {
      supplierName: f("Kestral Pipes & Fittings"),
      supplierGstin: f("27ZZHFK8008S1ZI"),
      invoiceNo: f("KPF-3321"),
      invoiceDate: f("14/11/2026"),
      taxableValue: f("18,900.00"),
      igst: f(null),
      cgst: f("1,701.00"),
      sgst: f("1,701.00"),
      cess: f(null),
      total: f("₹22,302"),
      placeOfSupply: f("Maharashtra"),
      ...fields,
    },
  });

const assess = (fields: Record<string, ReturnType<typeof f>> = {}, context = MAHARASHTRA_CLIENT) => assessBill(answer(fields), context);

describe("confidence: High", () => {
  it("a clean bill is High everywhere and needs no review", () => {
    const { fields, needsReview } = assess();
    expect(needsReview).toBe(false);
    for (const field of Object.values(fields)) expect(field).toMatchObject({ confidence: "high", reason: null });
    // canonical values: dates as ISO, money as 2-decimal text (exact paise)
    expect(fields.invoiceDate.value).toBe("2026-11-14");
    expect(fields.taxableValue.value).toBe("18900.00");
    expect(fields.total.value).toBe("22302.00");
    // blank taxes aren't charged
    expect(fields.igst.value).toBe("0.00");
    expect(fields.cess.value).toBe("0.00");
  });

  it("a ₹1 gap in the total is still High (same tolerance as matching)", () => {
    expect(assess({ total: f("22303.00") }).fields.total.confidence).toBe("high");
    expect(assess({ total: f("22303.01") }).fields.total.confidence).toBe("low");
  });

  it("an IGST bill from another state is High", () => {
    const { fields, needsReview } = assess({
      supplierGstin: f("29AAGCB7383J1Z4"),
      igst: f("3402.00"),
      cgst: f(null),
      sgst: f(null),
    });
    expect(needsReview).toBe(false);
    expect(fields.igst.confidence).toBe("high");
  });
});

describe("confidence: Low", () => {
  it("a missing required field", () => {
    const { fields, needsReview } = assess({ invoiceNo: f(null) });
    expect(needsReview).toBe(true);
    expect(fields.invoiceNo).toMatchObject({ confidence: "low", reason: "Not found on the bill. Type it in." });
  });

  it("a field the AI marked unclear, with its reason as a sentence", () => {
    const { fields } = assess({ invoiceNo: f("KPF-3321", { unclear: true, why: "the last digit is cut off in the photo" }) });
    expect(fields.invoiceNo).toMatchObject({ confidence: "low", reason: "The last digit is cut off in the photo." });
  });

  it("unclear with no reason gets a plain one", () => {
    expect(assess({ supplierName: f("Kestral", { unclear: true }) }).fields.supplierName.reason).toBe("Hard to read on the bill. Please check it.");
  });

  it("a GSTIN that fails its check digit", () => {
    const { fields } = assess({ supplierGstin: f("27ZZHFK8008S1ZJ") });
    expect(fields.supplierGstin.confidence).toBe("low");
    expect(fields.supplierGstin.reason).toMatch(/check/i);
  });

  it("a date that can't be read, or is outside the month", () => {
    expect(assess({ invoiceDate: f("31st Nov") }).fields.invoiceDate).toMatchObject({ confidence: "low", value: null, reason: "The date “31st Nov” couldn't be read." });
    const late = assess({ invoiceDate: f("28/10/2026") }).fields.invoiceDate;
    expect(late.confidence).toBe("low");
    expect(late.reason).toBe("28/10/2026 is outside November 2026. Check the date (an older bill filed late is fine).");
  });

  it("CGST ≠ SGST on a bill from the client's own state", () => {
    const { fields } = assess({ sgst: f("1,710.00"), total: f("22311.00") });
    expect(fields.cgst.confidence).toBe("low");
    expect(fields.sgst.reason).toBe("CGST (₹1,701.00) and SGST (₹1,710.00) should be equal on a bill from your own state.");
  });

  it("taxable + taxes ≠ total (more than ₹1)", () => {
    const { fields } = assess({ total: f("23302.00") });
    expect(fields.total).toMatchObject({ confidence: "low", reason: "Taxable value + GST is ₹22,302.00, but the total reads ₹23,302.00." });
  });

  it("the invoice number printed differently from how it was read", () => {
    const { fields } = assess({ invoiceNo: f("KLC/118/26", { seen: "KLC/1l8/26" }) });
    expect(fields.invoiceNo.reason).toBe("The bill shows “KLC/1l8/26”, read as “KLC/118/26”. Please confirm.");
  });

  it("confusable characters in an invoice number the AI flagged", () => {
    const { fields } = assess({ invoiceNo: f("SO-1005", { unclear: true }) });
    expect(fields.invoiceNo.confidence).toBe("low");
    // no reason from the AI: say which characters look alike
    expect(fields.invoiceNo.reason).toBe("“O” and “0” look alike in the invoice number. Please check it.");
    // the AI's own reason wins when it gave one
    expect(assess({ invoiceNo: f("SO-1005", { unclear: true, why: "ink smudge" }) }).fields.invoiceNo.reason).toBe("Ink smudge.");
  });

  it("text that isn't an amount", () => {
    expect(assess({ taxableValue: f("eighteen thousand") }).fields.taxableValue).toMatchObject({ confidence: "low", value: null });
  });
});

describe("confidence: Medium", () => {
  it("IGST on a bill from the client's own state", () => {
    const { fields, needsReview } = assess({ igst: f("3402.00"), cgst: f(null), sgst: f(null) });
    expect(fields.igst.confidence).toBe("medium");
    expect(fields.igst.reason).toMatch(/supplier is in Maharashtra like you/);
    expect(needsReview).toBe(false);
  });

  it("CGST + SGST on a bill from another state", () => {
    const { fields } = assess({ supplierGstin: f("29AAGCB7383J1Z4") });
    expect(fields.cgst.confidence).toBe("medium");
    expect(fields.cgst.reason).toMatch(/supplier is in Karnataka/);
  });

  it("a Low reason is never replaced by a later Medium one", () => {
    const { fields } = assess({ supplierGstin: f("29AAGCB7383J1Z4"), cgst: f("1701.00", { unclear: true, why: "smudged" }) });
    expect(fields.cgst).toMatchObject({ confidence: "low", reason: "Smudged." });
  });
});

describe("confidence: an empty answer", () => {
  it("flags every required field and still returns all eleven", () => {
    const { fields, needsReview } = assessBill(aiAnswerSchema.parse({ isBill: true, fields: {} }), MAHARASHTRA_CLIENT);
    expect(needsReview).toBe(true);
    expect(Object.keys(fields)).toHaveLength(11);
    expect(Object.values(fields).filter((field) => field.confidence === "low")).toHaveLength(6);
  });
});
