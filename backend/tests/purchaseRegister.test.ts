import { describe, expect, it } from "vitest";
import { buildBills, checkMapping, type Mapping, stageRegister, suggestMapping } from "../src/modules/uploads/parsers/purchaseRegister.js";
import { readUploadedFile } from "../src/modules/uploads/parsers/readFile.js";
import { csv, sample, xlsx } from "./helpers/files.js";

const stage = async (buffer: Buffer) => stageRegister(await readUploadedFile(buffer, { xlsx: true, csv: true }, "wrong"));
const thrown = async (work: () => Promise<unknown>) => {
  try {
    await work();
  } catch (error) {
    return error as { status: number; message: string };
  }
  throw new Error("expected an error");
};

const SAMPLE_MAPPING: Mapping = {
  supplierGstin: 2, supplierName: 1, invoiceNo: 3, invoiceDate: 4, taxableValue: 5, igst: 6, cgst: 7, sgst: 8, cess: 9, total: 10,
};

describe("staging the sample registers", () => {
  it.each(["purchase-register-nov-2026.xlsx", "purchase-register-nov-2026.csv"])(
    "%s: skips the title rows and the blank row, and guesses every column",
    async (name) => {
      const staged = await stage(sample(name));
      expect(staged.headers).toEqual(["Sl. No.", "Party Name", "Party GSTIN/UIN", "Bill No.", "Bill Date", "Assessable Value", "IGST Amt", "CGST Amt", "SGST Amt", "Cess Amt", "Bill Amount"]);
      expect(staged.rows).toHaveLength(24);
      expect(suggestMapping(staged.headers, null)).toEqual({ mapping: SAMPLE_MAPPING, source: "guessed" });
    },
  );

  it.each(["purchase-register-nov-2026.xlsx", "purchase-register-nov-2026.csv"])(
    "%s: reads every bill, with warnings only on the problem rows",
    async (name) => {
      const staged = await stage(sample(name));
      const { bills, skipped } = buildBills(staged.rows, SAMPLE_MAPPING, "2026-11");
      expect(skipped).toBe(0);
      expect(bills).toHaveLength(24);
      expect(bills[2]).toMatchObject({ invoiceNo: "INV-2026-0412", invoiceDate: "2026-11-05", taxableValue: 12_500_000, cgst: 1_125_000, total: 14_750_000 });
      expect(bills.find((bill) => bill.invoiceNo === "98")).toBeDefined();
      const problems = bills.filter((bill) => bill.problems.length).map((bill) => [bill.invoiceNo, bill.problems.map((p) => p.field)]);
      expect(problems).toEqual([
        ["PP-0998", ["invoiceDate"]],
        ["TOS-404", ["supplierGstin"]],
        [null, ["invoiceNo"]],
      ]);
    },
  );
});

describe("finding the header row", () => {
  it("allows title rows above it and repeated headers on later pages", async () => {
    const staged = await stage(csv([
      ["My Firm"], ["Purchase Register"], ["GSTIN", "Invoice No", "Invoice Date", "Taxable Value"],
      ["27ZZAFZ1001K1ZB", "A-1", "01/11/2026", "100"],
      ["GSTIN", "Invoice No", "Invoice Date", "Taxable Value"],
      ["27ZZAFZ1001K1ZB", "A-2", "02/11/2026", "200"],
    ]));
    expect(staged.headerRow).toBe(3);
    expect(staged.rows.map((row) => row.cells[1])).toEqual(["A-1", "A-2"]);
  });

  it("refuses a file without recognisable headings", async () => {
    expect(await thrown(() => stage(csv([["a", "b"], ["1", "2"]])))).toMatchObject({ status: 400, message: expect.stringContaining("column headings") });
  });

  it("refuses headings with no rows", async () => {
    expect(await thrown(() => stage(csv([["GSTIN", "Bill No", "Bill Date"]])))).toMatchObject({ status: 400, message: expect.stringContaining("no rows") });
  });

  it("refuses 20,001 rows", async () => {
    const rows = [["GSTIN", "Bill No", "Bill Date", "Taxable"], ...Array.from({ length: 20_001 }, (_, i) => ["27ZZAFZ1001K1ZB", `B${i}`, "01/11/2026", "1"])];
    expect(await thrown(() => stage(csv(rows)))).toMatchObject({ status: 400, message: expect.stringContaining("20,000") });
    expect(await thrown(async () => stage(await xlsx({ R: rows })))).toMatchObject({ status: 400, message: expect.stringContaining("20,000") });
  });
});

describe("suggestMapping", () => {
  it("uses last month's columns when the headers are the same", () => {
    const headers = ["Ref", "Vendor", "Tax ID", "Doc Dt", "Base"];
    const saved = { invoiceNo: "Ref", supplierName: "Vendor", supplierGstin: "Tax ID", invoiceDate: "Doc Dt", taxableValue: "Base" };
    expect(suggestMapping(headers, saved)).toEqual({
      mapping: { invoiceNo: 0, supplierName: 1, supplierGstin: 2, invoiceDate: 3, taxableValue: 4, igst: null, cgst: null, sgst: null, cess: null, total: null },
      source: "saved",
    });
  });

  it("falls back to guessing when last month's headers are gone", () => {
    const result = suggestMapping(["GSTIN", "Bill No", "Bill Date", "Taxable Value"], { invoiceNo: "Ref" });
    expect(result.source).toBe("guessed");
    expect(result.mapping).toMatchObject({ supplierGstin: 0, invoiceNo: 1, invoiceDate: 2, taxableValue: 3 });
  });
});

describe("checkMapping", () => {
  it.each([
    [{ ...SAMPLE_MAPPING, invoiceNo: null }, "Pick the column for Invoice number."],
    [{ ...SAMPLE_MAPPING, total: 11 }, "The column picked for Invoice total isn't in this file."],
    [{ ...SAMPLE_MAPPING, total: 1.5 }, "The column picked for Invoice total isn't in this file."],
    [{ ...SAMPLE_MAPPING, supplierName: 3 }, "One column can't be both Supplier name and Invoice number."],
  ])("refuses %j", (mapping, message) => {
    expect(() => checkMapping(mapping, 11)).toThrow(message);
  });

  it("allows leaving optional columns out", () => {
    expect(checkMapping({ supplierGstin: 0, invoiceNo: 1, invoiceDate: 2, taxableValue: 3 }, 4)).toMatchObject({ cess: null, total: null });
  });
});

describe("row problems are warnings", () => {
  const mapping: Mapping = { supplierGstin: 0, supplierName: null, invoiceNo: 1, invoiceDate: 2, taxableValue: 3, igst: 4, cgst: 5, sgst: 6, cess: null, total: 7 };
  const row = (n: number, cells: (string | number | null)[]) => ({ row: n, cells });

  it("lists each problem and keeps the row", () => {
    const { bills } = buildBills(
      [
        row(2, ["27ZZAFZ1001K1ZB", "A-1", "31/11/2026", "abc", "", "9", "9", "200"]),
        row(3, ["", "", "2026-11-04", "(100)", "18", "9", "8", "1,000"]),
        row(4, ["27ZZAFZ1001K1ZB", "a-1", "45000", "100", "", "", "", "100"]),
      ],
      mapping,
      "2026-11",
    );
    expect(bills).toHaveLength(3);
    expect(bills[0].problems.map((p) => p.message)).toEqual([
      "Can't read the date “31/11/2026”. Use dd/mm/yyyy.",
      "Can't read the Taxable value “abc”.",
    ]);
    expect(bills[1]).toMatchObject({ taxableValue: -10_000, supplierGstin: null, invoiceNo: null });
    expect(bills[1].problems.map((p) => p.field)).toEqual(["supplierGstin", "invoiceNo", "igst", "cgst", "total"]);
    // Excel serial 45000 is in 2023, and the same invoice as row 2 (any case)
    expect(bills[2].problems.map((p) => p.message)).toEqual([
      "Dated 15/03/2023, which is outside November 2026.",
      "Same supplier and invoice number as row 2.",
    ]);
  });

  it("skips empty rows and totals lines", () => {
    const { bills, skipped } = buildBills(
      [row(2, ["", "", "", "", "", "", "", ""]), row(3, ["Grand Total", null, null, "1,000", null, "90", "90", "1,180"]), row(4, ["27ZZAFZ1001K1ZB", "A-9", "01/11/2026", "100", 0, 9, 9, 118])],
      mapping,
      "2026-11",
    );
    expect(skipped).toBe(2);
    expect(bills).toHaveLength(1);
    expect(bills[0].problems).toEqual([]);
  });
});
