import { describe, expect, it } from "vitest";
import { checkGstr2bBelongsTo, parseGstr2bExcel, parseGstr2bJson, summariseGstr2b } from "../src/modules/uploads/parsers/gstr2b.js";
import { readUploadedFile } from "../src/modules/uploads/parsers/readFile.js";
import { sample, xlsx } from "./helpers/files.js";

const CLIENT = { gstin: "27AAPFU0939F1ZV" };
const sampleJson = () => JSON.parse(sample("gstr2b-nov-2026.json").toString("utf8"));
const readSheets = async (buffer: Buffer) => {
  const read = await readUploadedFile(buffer, { xlsx: true, json: true }, "wrong");
  if (read.kind !== "xlsx") throw new Error("expected xlsx");
  return read.sheets;
};
const thrown = (work: () => unknown) => {
  try {
    work();
  } catch (error) {
    return error as { status: number; message: string };
  }
  throw new Error("expected an error");
};

describe("GSTR-2B JSON", () => {
  it("reads b2b, b2ba and cdnr, and counts the other sections", () => {
    const file = parseGstr2bJson(sample("gstr2b-nov-2026.json").toString("utf8"));
    expect(file.gstin).toBe("27AAPFU0939F1ZV");
    expect(file.month).toBe("2026-11");
    expect(summariseGstr2b(file)).toEqual({
      invoices: 22,
      suppliers: 13,
      // tax on the available invoices, minus the credit note, minus the "ITC not available" one
      totalItcPaise: 21_032_100,
      sections: { b2b: 20, b2ba: 1, cdnr: 1 },
      notUsed: { isd: 1 },
      skipped: [],
    });
  });

  it("keeps invoice numbers exactly as filed and amounts in paise", () => {
    const file = parseGstr2bJson(sample("gstr2b-nov-2026.json").toString("utf8"));
    const doc = file.docs.find((d) => d.documentNo === "INV/2026/0412");
    expect(doc).toMatchObject({ section: "b2b", supplierName: "Quillon Steel Traders", documentDate: "2026-11-05", taxableValue: 12_500_000, cgst: 1_125_000, sgst: 1_125_000 });
    expect(file.docs.find((d) => d.documentNo === "0098")).toBeDefined();
    expect(file.docs.find((d) => d.section === "b2ba")).toMatchObject({ documentNo: "GG/1102A", originalDocumentNo: "GG/1102", originalDocumentDate: "2026-11-05" });
    expect(file.docs.find((d) => d.section === "cdnr")).toMatchObject({ documentNo: "CN-0007", documentType: "C" });
    expect(file.docs.find((d) => d.documentNo === "SA/889")).toMatchObject({ itcAvailable: false, itcReason: "P" });
    expect(file.docs.find((d) => d.documentNo === "PP-0998")).toMatchObject({ documentDate: "2026-10-28", supplierPeriod: "2026-11" });
  });

  it("also reads the API wrapper and totals on the document", () => {
    const wrapped = { status: 1, data: { data: { gstin: "27AAPFU0939F1ZV", rtnprd: "112026", docdata: {
      b2b: [{ ctin: "27ZZAFZ1001K1ZB", inv: [{ inum: 77, dt: "01-11-2026", val: 118, txval: 100, cgst: 9, sgst: 9 }] }],
    } } } };
    const file = parseGstr2bJson(JSON.stringify(wrapped));
    expect(file.docs[0]).toMatchObject({ documentNo: "77", taxableValue: 10_000, cgst: 900, sgst: 900 });
  });

  it("skips documents it can't read and says why", () => {
    const json = sampleJson();
    json.data.docdata.b2b[0].inv[0].dt = "not a date";
    const file = parseGstr2bJson(JSON.stringify(json));
    expect(file.docs).toHaveLength(21);
    expect(file.skipped).toEqual([expect.stringContaining("valid date")]);
  });

  it.each([
    ["{ broken", "damaged"],
    ['{"hello":"world"}', "doesn't look like a GSTR-2B"],
    ['{"b2b":[{"ctin":"27ZZAFZ1001K1ZB","cfs":"Y","inv":[]}]}', "GSTR-2A"],
    ['{"data":{"gstin":"27AAPFU0939F1ZV","rtnprd":"2026-11"}}', "doesn't look like a GSTR-2B"],
  ])("refuses %s", (text, message) => {
    expect(thrown(() => parseGstr2bJson(text))).toMatchObject({ status: 400, message: expect.stringContaining(message) });
  });

  it("refuses more than 20,000 documents", () => {
    const inv = Array.from({ length: 20_001 }, (_, i) => ({ inum: `I${i}`, dt: "01-11-2026", items: [{ txval: 1 }] }));
    const json = { data: { gstin: "27AAPFU0939F1ZV", rtnprd: "112026", docdata: { b2b: [{ ctin: "27ZZAFZ1001K1ZB", inv }] } } };
    expect(thrown(() => parseGstr2bJson(JSON.stringify(json)))).toMatchObject({ status: 400, message: expect.stringContaining("20,000") });
  });
});

describe("GSTR-2B Excel", () => {
  it("gives the same result as the JSON", async () => {
    const fromExcel = parseGstr2bExcel(await readSheets(sample("gstr2b-nov-2026.xlsx")));
    const fromJson = parseGstr2bJson(sample("gstr2b-nov-2026.json").toString("utf8"));
    expect(fromExcel.gstin).toBe(fromJson.gstin);
    expect(fromExcel.month).toBe(fromJson.month);
    expect(summariseGstr2b(fromExcel)).toEqual(summariseGstr2b(fromJson));
    // same documents, field by field (only the Excel knows its row numbers)
    const strip = (docs: typeof fromJson.docs) =>
      docs.map(({ sourceRow: _row, itcReason: _reason, ...doc }) => doc).sort((a, b) => a.documentNo.localeCompare(b.documentNo));
    expect(strip(fromExcel.docs)).toEqual(strip(fromJson.docs));
  });

  it("finds the period from a month name and the financial year", async () => {
    const book = await xlsx({
      "Read me": [["Financial Year", "2026-27"], ["Tax Period", "February"], ["GSTIN", "27AAPFU0939F1ZV"]],
      B2B: [["GSTIN of supplier", "Trade/Legal name", "Invoice number", "Invoice Date", "Taxable Value (₹)", "Central Tax(₹)", "State/UT Tax(₹)"],
        ["27ZZAFZ1001K1ZB", "Zentrix Paint House", "Z-1", "03/02/2027", 100, 9, 9]],
    });
    const file = parseGstr2bExcel(await readSheets(book));
    expect(file.month).toBe("2027-02");
    expect(file.docs[0]).toMatchObject({ documentNo: "Z-1", documentDate: "2027-02-03", sourceRow: 2 });
  });

  it("says so when the layout isn't a GSTR-2B", async () => {
    const book = await xlsx({ Sheet1: [["Name", "Amount"], ["x", 1]] });
    expect(thrown(() => parseGstr2bExcel([]))).toMatchObject({ status: 400 });
    const sheets = await readSheets(book);
    expect(thrown(() => parseGstr2bExcel(sheets))).toMatchObject({ status: 400, message: expect.stringContaining("doesn't look like a GSTR-2B") });
  });

  it("says so when a B2B sheet has no recognisable columns", async () => {
    const book = await xlsx({ "Read me": [["Tax Period", "112026"], ["GSTIN", "27AAPFU0939F1ZV"]], B2B: [["Something"], ["else"]] });
    const sheets = await readSheets(book);
    expect(thrown(() => parseGstr2bExcel(sheets))).toMatchObject({ status: 400, message: expect.stringContaining("B2B sheet") });
  });
});

describe("checkGstr2bBelongsTo", () => {
  const file = () => parseGstr2bJson(sample("gstr2b-nov-2026.json").toString("utf8"));

  it("accepts this client's file for this month", () => {
    expect(() => checkGstr2bBelongsTo(file(), CLIENT, "2026-11")).not.toThrow();
  });

  it("refuses another client's GSTR-2B", () => {
    expect(thrown(() => checkGstr2bBelongsTo(file(), { gstin: "29AAGCB7383J1Z4" }, "2026-11"))).toMatchObject({
      status: 400,
      message: "This GSTR-2B is for GSTIN 27AAPFU0939F1ZV, but this client's GSTIN is 29AAGCB7383J1Z4. Check you picked the right client.",
    });
  });

  it("refuses another month's GSTR-2B", () => {
    expect(thrown(() => checkGstr2bBelongsTo(file(), CLIENT, "2026-10"))).toMatchObject({
      status: 400,
      message: "This GSTR-2B is for November 2026, but this page is October 2026.",
    });
  });
});
