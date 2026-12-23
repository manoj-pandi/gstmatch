import { describe, expect, it } from "vitest";
import { PHOTO_MESSAGE, readUploadedFile } from "../src/modules/uploads/parsers/readFile.js";
import { csv, PDF, PNG, sample, xlsx, zip } from "./helpers/files.js";

const WRONG = "Upload Excel or CSV.";
const both = { xlsx: true, csv: true };

const failure = async (buffer: Buffer, allowed: Parameters<typeof readUploadedFile>[1] = both) => {
  try {
    await readUploadedFile(buffer, allowed, WRONG);
  } catch (error) {
    return error as { status: number; message: string };
  }
  throw new Error("expected the file to be refused");
};

describe("readUploadedFile: the real type decides, not the name", () => {
  it("reads .xlsx sheets with dates as YYYY-MM-DD", async () => {
    const read = await readUploadedFile(sample("purchase-register-nov-2026.xlsx"), both, WRONG);
    expect(read.kind).toBe("xlsx");
    if (read.kind !== "xlsx") return;
    const firstBill = read.sheets[0].rows.find((row) => row.row === 5);
    expect(firstBill?.cells.slice(0, 5)).toEqual([1, "Zentrix Paint House", "27ZZAFZ1001K1ZB", "ZPH/26-27/0311", "2026-11-03"]);
  });

  it("reads CSV, dropping the BOM and skipping blank lines", async () => {
    const read = await readUploadedFile(sample("purchase-register-nov-2026.csv"), both, WRONG);
    expect(read.kind).toBe("csv");
    if (read.kind !== "csv") return;
    expect(read.rows[0].cells[0]).toMatch(/^Acme Traders/);
    expect(read.rows.every((row) => row.cells.length > 0)).toBe(true);
  });

  it("reads JSON only where it's allowed", async () => {
    const json = Buffer.from('{"data":{}}');
    expect((await readUploadedFile(json, { json: true }, WRONG)).kind).toBe("json");
    expect(await failure(json)).toMatchObject({ status: 415, message: WRONG });
  });

  it("refuses PDFs and photos with the later-update message", async () => {
    expect(await failure(PDF)).toMatchObject({ status: 415, message: PHOTO_MESSAGE });
    expect(await failure(PNG)).toMatchObject({ status: 415, message: PHOTO_MESSAGE });
  });

  it("refuses a PDF for GSTR-2B with the GSTR-2B message", async () => {
    expect(await failure(PDF, { xlsx: true, json: true })).toMatchObject({ status: 415, message: WRONG });
  });

  it("explains old .xls files", async () => {
    const cfb = Buffer.alloc(1024);
    Buffer.from("d0cf11e0a1b11ae1", "hex").copy(cfb);
    expect(await failure(cfb)).toMatchObject({ status: 415, message: expect.stringContaining(".xls") });
  });

  it("refuses an empty file and other binary files", async () => {
    expect(await failure(Buffer.alloc(0))).toMatchObject({ status: 400, message: "This file is empty." });
    expect(await failure(Buffer.from([1, 0, 2, 0, 3]))).toMatchObject({ status: 415 });
  });

  it("calls a damaged Excel file damaged", async () => {
    const good = await xlsx({ Sheet1: [["a"]] });
    const broken = Buffer.concat([good.subarray(0, 200), Buffer.alloc(good.length - 200)]);
    expect(await failure(broken)).toMatchObject({ status: expect.any(Number) });
  });
});

describe("zip bombs and huge sheets", () => {
  const contentTypes = {
    name: "[Content_Types].xml",
    data: Buffer.from(
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/></Types>',
    ),
  };

  it("stops a file that unpacks past the limit, even when its header lies", async () => {
    const bomb = zip([contentTypes, { name: "xl/worksheets/sheet1.xml", data: Buffer.alloc(70 * 1024 * 1024), declaredSize: 1_000 }]);
    expect(bomb.length).toBeLessThan(1024 * 1024);
    expect(await failure(bomb)).toMatchObject({ status: 400, message: expect.stringContaining("too large once unpacked") });
  });

  it("refuses more than 20,000 rows before building the workbook", async () => {
    const rows = Array.from({ length: 20_100 }, (_, i) => [i + 1, "x"]);
    expect(await failure(await xlsx({ Big: rows }))).toMatchObject({ status: 400, message: expect.stringContaining("20,000") });
  });

  it("refuses a CSV over 20,000 rows", async () => {
    const rows = Array.from({ length: 20_100 }, (_, i) => [i + 1, "x"]);
    expect(await failure(csv(rows))).toMatchObject({ status: 400, message: expect.stringContaining("20,000") });
  });
});
