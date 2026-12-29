// Writes the fake sample files in ../samples (see samples/README.md):
//   npm run samples
// Every business and GSTIN here is made up. GSTINs get a correct check digit
// so they pass validation, but the PANs inside them start with "ZZ".
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import ExcelJS from "exceljs";
import { gstinCheckChar } from "../src/lib/gstin.js";

const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "samples");
const CLIENT = { name: "Acme Traders", gstin: "27AAPFU0939F1ZV" };

const gstin = (state: string, pan: string) => `${state}${pan}1Z${gstinCheckChar(`${state}${pan}1Z`)}`;

const S = {
  A: { name: "Zentrix Paint House", gstin: gstin("27", "ZZAFZ1001K") },
  B: { name: "Quillon Steel Traders", gstin: gstin("27", "ZZBFQ2002L") },
  C: { name: "Brightwick Cement Co", gstin: gstin("29", "ZZCCB3003M") },
  D: { name: "Novaloom Textiles", gstin: gstin("27", "ZZDFN4004N") },
  E: { name: "Tarnell Hardware Supply", gstin: gstin("33", "ZZEFT5005P") },
  F: { name: "Ombrel Electricals", gstin: gstin("27", "ZZFCO6006Q") },
  G: { name: "Velmora Plywood", gstin: gstin("24", "ZZGFV7007R") },
  H: { name: "Kestral Pipes & Fittings", gstin: gstin("27", "ZZHFK8008S") },
  I: { name: "Larkspur Logistics", gstin: gstin("27", "ZZIFL9009T") },
  J: { name: "Pinecrest Packaging", gstin: gstin("27", "ZZJCP1010U") },
  K: { name: "Ironvale Fasteners", gstin: gstin("07", "ZZKFI1111V") },
  L: { name: "Saffronfield Agencies", gstin: gstin("27", "ZZLFS1212W") },
  M: { name: "Glimmer Glass Works", gstin: gstin("27", "ZZMCG1313X") },
  N: { name: "Northwind Tools Mart", gstin: gstin("27", "ZZNFN1414Y") },
  O: { name: "Tamarind Office Supplies", gstin: gstin("27", "ZZOFT1515Z") },
};
type Key = keyof typeof S;

// Tax for a taxable value at a rate: IGST between states, CGST + SGST inside Maharashtra.
const tax = (key: Key, taxable: number, rate: number) => {
  const total = Math.round(taxable * rate) / 100;
  if (S[key].gstin.startsWith("27")) {
    const half = Math.round(total * 50) / 100;
    return { igst: 0, cgst: half, sgst: half };
  }
  return { igst: total, cgst: 0, sgst: 0 };
};
const round2 = (n: number) => Math.round(n * 100) / 100;

type Doc = {
  key: Key;
  no: string;
  date: string; // dd-mm-yyyy (the 2B JSON's format)
  taxable: number;
  rate: number;
  section?: "b2b" | "b2ba" | "cdnr";
  original?: { no: string; date: string };
  noteType?: "C" | "D";
  itc?: { available: false; reason: string };
};

// ----- GSTR-2B: what suppliers filed (22 documents, 13 suppliers) -----
const GSTR2B: Doc[] = [
  { key: "A", no: "ZPH/26-27/0311", date: "03-11-2026", taxable: 48_500, rate: 18 },
  { key: "A", no: "ZPH/26-27/0342", date: "17-11-2026", taxable: 12_750, rate: 18 },
  { key: "B", no: "INV/2026/0412", date: "05-11-2026", taxable: 1_25_000, rate: 18 }, // books: INV-2026-0412
  { key: "B", no: "INV/2026/0437", date: "21-11-2026", taxable: 86_400, rate: 18 },
  { key: "C", no: "BWC-7781", date: "02-11-2026", taxable: 2_10_000, rate: 28 },
  { key: "C", no: "BWC-7802", date: "12-11-2026", taxable: 1_05_000, rate: 28 },
  { key: "C", no: "BWC-7840", date: "26-11-2026", taxable: 52_500, rate: 28 },
  { key: "D", no: "NT/1189", date: "08-11-2026", taxable: 15_250, rate: 18 }, // books: ₹0.40 more tax
  { key: "E", no: "THS-2026-118", date: "06-11-2026", taxable: 33_600, rate: 18 },
  { key: "E", no: "THS-2026-131", date: "19-11-2026", taxable: 42_000, rate: 18 }, // books: tax at 12%
  { key: "F", no: "OE/4410", date: "04-11-2026", taxable: 27_800, rate: 18 },
  { key: "F", no: "OE/4466", date: "23-11-2026", taxable: 9_400, rate: 18 },
  { key: "F", no: "CN-0007", date: "25-11-2026", taxable: 2_000, rate: 18, section: "cdnr", noteType: "C" }, // credit note
  { key: "G", no: "VP/2627/055", date: "10-11-2026", taxable: 64_000, rate: 18 },
  { key: "H", no: "KPF-3321", date: "14-11-2026", taxable: 18_900, rate: 18 }, // not in the books
  { key: "J", no: "PP-0998", date: "28-10-2026", taxable: 22_400, rate: 12 }, // October bill, filed in November
  { key: "K", no: "0098", date: "11-11-2026", taxable: 31_200, rate: 18 }, // books: 98
  { key: "K", no: "0105", date: "24-11-2026", taxable: 14_600, rate: 18 },
  { key: "L", no: "SA/889", date: "13-11-2026", taxable: 7_500, rate: 18, itc: { available: false, reason: "P" } },
  { key: "M", no: "GG/1102A", date: "05-11-2026", taxable: 19_800, rate: 18, section: "b2ba", original: { no: "GG/1102", date: "05-11-2026" } },
  { key: "N", no: "NTM-5012", date: "09-11-2026", taxable: 11_200, rate: 18 },
  { key: "N", no: "NTM-5047", date: "27-11-2026", taxable: 23_450, rate: 18 },
];

// ----- purchase register: the client's books -----
type Bill = { key: Key | "?"; no: string; date: string; taxable: number; igst: number; cgst: number; sgst: number; total: number; gstin?: string; name?: string };
const fromDoc = (doc: Doc, change: Partial<Bill> = {}): Bill => {
  const t = tax(doc.key, doc.taxable, doc.rate);
  const bill = { key: doc.key, no: doc.no, date: doc.date.replace(/-/g, "/"), taxable: doc.taxable, ...t, total: 0, ...change };
  bill.total = change.total ?? round2(bill.taxable + bill.igst + bill.cgst + bill.sgst);
  return bill;
};
const byNo = (no: string) => GSTR2B.find((doc) => doc.no === no) as Doc;

const BOOKS: Bill[] = [
  fromDoc(byNo("ZPH/26-27/0311")),
  fromDoc(byNo("ZPH/26-27/0342")),
  fromDoc(byNo("INV/2026/0412"), { no: "INV-2026-0412" }),
  fromDoc(byNo("INV/2026/0437")),
  fromDoc(byNo("BWC-7781")),
  fromDoc(byNo("BWC-7802")),
  fromDoc(byNo("BWC-7840")),
  fromDoc(byNo("NT/1189"), { cgst: 1_372.7, sgst: 1_372.7 }),
  fromDoc(byNo("THS-2026-118")),
  fromDoc(byNo("THS-2026-131"), { igst: 5_040 }),
  fromDoc(byNo("OE/4410")),
  fromDoc(byNo("OE/4466")),
  fromDoc(byNo("VP/2627/055")),
  fromDoc(byNo("PP-0998")),
  fromDoc(byNo("0098"), { no: "98" }),
  fromDoc(byNo("0105")),
  fromDoc(byNo("SA/889")),
  fromDoc(byNo("GG/1102A")),
  fromDoc(byNo("NTM-5012")),
  fromDoc(byNo("NTM-5047")),
  // not in GSTR-2B: the supplier hasn't filed these
  { key: "I", no: "LL/2026/771", date: "07/11/2026", taxable: 16_000, ...tax("I", 16_000, 18), total: 18_880 },
  { key: "I", no: "LL/2026/802", date: "22/11/2026", taxable: 8_500, ...tax("I", 8_500, 18), total: 10_030 },
  // a GSTIN typed wrong (last character)
  {
    key: "?", name: S.O.name, gstin: `${S.O.gstin.slice(0, 14)}${S.O.gstin.endsWith("A") ? "B" : "A"}`,
    no: "TOS-404", date: "15/11/2026", taxable: 4_200, ...tax("O", 4_200, 18), total: 4_956,
  },
  // the invoice number was left out
  { key: "A", no: "", date: "29/11/2026", taxable: 6_300, ...tax("A", 6_300, 18), total: 7_434 },
];

// ----- GSTR-2B JSON -----
const item = (doc: Doc) => {
  const t = tax(doc.key, doc.taxable, doc.rate);
  return { num: 1, rt: doc.rate, txval: doc.taxable, igst: t.igst, cgst: t.cgst, sgst: t.sgst, cess: 0 };
};
const value = (doc: Doc) => {
  const t = tax(doc.key, doc.taxable, doc.rate);
  return round2(doc.taxable + t.igst + t.cgst + t.sgst);
};
const docJson = (doc: Doc) => ({
  ...(doc.section === "cdnr" ? { ntnum: doc.no, typ: doc.noteType, suptyp: "R" } : { inum: doc.no, typ: "R" }),
  ...(doc.original && { oinum: doc.original.no, oidt: doc.original.date }),
  dt: doc.date,
  val: value(doc),
  pos: "27",
  rev: "N",
  itcavl: doc.itc ? "N" : "Y",
  rsn: doc.itc?.reason ?? "",
  diffprcnt: 1,
  srctyp: "",
  irn: "",
  irngendate: "",
  items: [item(doc)],
});
const section = (name: "b2b" | "b2ba" | "cdnr") => {
  const docs = GSTR2B.filter((doc) => (doc.section ?? "b2b") === name);
  const keys = [...new Set(docs.map((doc) => doc.key))];
  return keys.map((key) => ({
    ctin: S[key].gstin,
    trdnm: S[key].name,
    supfildt: "11-12-2026",
    supprd: "112026",
    [name === "cdnr" ? "nt" : "inv"]: docs.filter((doc) => doc.key === key).map(docJson),
  }));
};

const gstr2bJson = {
  chksum: "demo-file-not-a-real-checksum",
  data: {
    gstin: CLIENT.gstin,
    rtnprd: "112026",
    version: "1.0",
    gendt: "14-12-2026",
    docdata: {
      b2b: section("b2b"),
      b2ba: section("b2ba"),
      cdnr: section("cdnr"),
      // a section we don't read yet: counted as "not used"
      isd: [{ doclist: [{ doctyp: "I", docnum: "ISD-77", docdt: "09-11-2026", itcelg: "Y", igst: 900, cgst: 0, sgst: 0, cess: 0 }] }],
    },
  },
};

// ----- GSTR-2B Excel (laid out like the portal's download) -----
const AMOUNT = "#,##0.00";
const addSectionSheet = (book: ExcelJS.Workbook, name: string, title: string, sectionName: "b2b" | "b2ba" | "cdnr") => {
  const sheet = book.addWorksheet(name);
  sheet.addRow(["Goods and Services Tax - GSTR 2B"]);
  sheet.addRow([title]);
  sheet.addRow([]);
  sheet.addRow([]);
  const docLabel = sectionName === "cdnr" ? "Credit note/Debit note details" : "Invoice details";
  const docCols =
    sectionName === "cdnr"
      ? ["Note number", "Note type", "Note Supply type", "Note date", "Note Value (₹)"]
      : ["Invoice number", "Invoice type", "Invoice Date", "Invoice Value(₹)"];
  const lead = sectionName === "b2ba" ? ["Original details", ""] : [];
  const leadSub = sectionName === "b2ba" ? ["Original Invoice number", "Original Invoice date"] : [];
  const tail = ["Place of supply", "Supply Attract Reverse Charge", "Taxable Value (₹)", "Tax Amount", "", "", "",
    "GSTR-1/IFF/GSTR-1A/5 Period", "GSTR-1/IFF/GSTR-1A/5 Filing Date", "ITC Availability", "Reason", "Applicable % of Tax Rate"];
  const top = [...lead, "GSTIN of supplier", "Trade/Legal name", docLabel, ...docCols.slice(1).map(() => ""), ...tail];
  const sub = [...leadSub, "GSTIN of supplier", "Trade/Legal name", ...docCols, "Place of supply", "Supply Attract Reverse Charge",
    "Taxable Value (₹)", "Integrated Tax(₹)", "Central Tax(₹)", "State/UT Tax(₹)", "Cess(₹)",
    "GSTR-1/IFF/GSTR-1A/5 Period", "GSTR-1/IFF/GSTR-1A/5 Filing Date", "ITC Availability", "Reason", "Applicable % of Tax Rate"];
  sheet.addRow(top);
  sheet.addRow(sub);
  // merge group headers across, and single headers down, like the portal
  let col = 1;
  const mergeDown = (c: number) => sheet.mergeCells(5, c, 6, c);
  if (lead.length) { sheet.mergeCells(5, 1, 5, 2); col = 3; }
  mergeDown(col); mergeDown(col + 1);
  sheet.mergeCells(5, col + 2, 5, col + 1 + docCols.length);
  const afterDoc = col + 2 + docCols.length;
  mergeDown(afterDoc); mergeDown(afterDoc + 1); mergeDown(afterDoc + 2);
  sheet.mergeCells(5, afterDoc + 3, 5, afterDoc + 6);
  for (let c = afterDoc + 7; c <= afterDoc + 11; c++) mergeDown(c);
  [5, 6].forEach((r) => (sheet.getRow(r).font = { bold: true }));

  for (const doc of GSTR2B.filter((d) => (d.section ?? "b2b") === sectionName)) {
    const t = tax(doc.key, doc.taxable, doc.rate);
    const date = doc.date.replace(/-/g, "/");
    const docCells = sectionName === "cdnr"
      ? [doc.no, doc.noteType === "C" ? "Credit Note" : "Debit Note", "Regular", date, value(doc)]
      : [doc.no, "Regular", date, value(doc)];
    const row = sheet.addRow([
      ...(doc.original ? [doc.original.no, doc.original.date.replace(/-/g, "/")] : []),
      S[doc.key].gstin, S[doc.key].name, ...docCells, "Maharashtra", "No", doc.taxable, t.igst, t.cgst, t.sgst, 0,
      "Nov'26", "11/12/2026", doc.itc ? "No" : "Yes", doc.itc ? "POS and supplier state are same but recipient state is different" : "", "",
    ]);
    row.eachCell((cell) => { if (typeof cell.value === "number") cell.numFmt = AMOUNT; });
  }
  sheet.columns.forEach((column) => (column.width = 18));
};

const gstr2bExcel = async () => {
  const book = new ExcelJS.Workbook();
  const readMe = book.addWorksheet("Read me");
  readMe.addRow(["Goods and Services Tax - GSTR-2B"]);
  readMe.addRow([]);
  readMe.addRow(["Financial Year", "2026-27"]);
  readMe.addRow(["Tax Period", "November"]);
  readMe.addRow(["GSTIN", CLIENT.gstin]);
  readMe.addRow(["Legal Name", `${CLIENT.name} (sample)`]);
  readMe.addRow(["Trade Name", CLIENT.name]);
  readMe.addRow(["Date of generation", "14/12/2026"]);
  readMe.getColumn(1).width = 22;
  const summary = book.addWorksheet("ITC Available");
  summary.addRow(["Summary of ITC available (sample file; not read by GSTMatch)"]);
  addSectionSheet(book, "B2B", "Taxable inbound supplies received from registered persons", "b2b");
  addSectionSheet(book, "B2BA", "Amendments to previously filed invoices by supplier", "b2ba");
  addSectionSheet(book, "B2B-CDNR", "Debit/Credit notes (Original)", "cdnr");
  const isd = book.addWorksheet("ISD");
  isd.addRow(["Goods and Services Tax - GSTR 2B"]);
  isd.addRow(["ISD credits"]);
  isd.addRow([]);
  isd.addRow([]);
  isd.addRow(["GSTIN of ISD", "Trade/Legal name", "ISD document type", "ISD Invoice number", "ISD Invoice date", "Integrated Tax(₹)"]);
  isd.addRow([gstin("27", "ZZPCI1616A"), "Head Office ISD (sample)", "Invoice", "ISD-77", "09/11/2026", 900]);
  return Buffer.from(await book.xlsx.writeBuffer());
};

// ----- purchase register -----
const HEADERS = ["Sl. No.", "Party Name", "Party GSTIN/UIN", "Bill No.", "Bill Date", "Assessable Value", "IGST Amt", "CGST Amt", "SGST Amt", "Cess Amt", "Bill Amount"];
const billCells = (bill: Bill) => [
  bill.name ?? (bill.key === "?" ? "" : S[bill.key].name),
  bill.gstin ?? (bill.key === "?" ? "" : S[bill.key].gstin),
  bill.no,
  bill.date,
];
const inr = (n: number) => n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
// the blank row goes after the 12th bill
const BLANK_AFTER = 12;

const registerExcel = async () => {
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet("Purchase Register");
  sheet.addRow([`${CLIENT.name} — Purchase Register`]);
  sheet.addRow(["1-Nov-2026 to 30-Nov-2026"]);
  sheet.addRow([]);
  sheet.addRow(HEADERS).font = { bold: true };
  BOOKS.forEach((bill, index) => {
    const [name, partyGstin, no, date] = billCells(bill);
    const [d, m, y] = date.split("/").map(Number);
    const row = sheet.addRow([index + 1, name, partyGstin, no, new Date(Date.UTC(y, m - 1, d)), bill.taxable, bill.igst, bill.cgst, bill.sgst, 0, bill.total]);
    row.getCell(5).numFmt = "dd/mm/yyyy";
    for (let c = 6; c <= 11; c++) row.getCell(c).numFmt = AMOUNT;
    if (index + 1 === BLANK_AFTER) sheet.addRow([]);
  });
  sheet.columns.forEach((column) => (column.width = 16));
  sheet.getColumn(2).width = 28;
  return Buffer.from(await book.xlsx.writeBuffer());
};

const csvCell = (value: string | number) => {
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};
const registerCsv = (bills = BOOKS, range = "1-Nov-2026 to 30-Nov-2026", blankAfter = BLANK_AFTER) => {
  const lines = [csvCell(`${CLIENT.name} — Purchase Register (${range})`), HEADERS.map(csvCell).join(",")];
  bills.forEach((bill, index) => {
    lines.push([index + 1, ...billCells(bill), inr(bill.taxable), inr(bill.igst), inr(bill.cgst), inr(bill.sgst), "0.00", inr(bill.total)].map(csvCell).join(","));
    if (index + 1 === blankAfter) lines.push("");
  });
  // a BOM so Excel opens the ₹ and — signs correctly
  return `\uFEFF${lines.join("\r\n")}\r\n`;
};

// ----- December 2026: a second month for the Reports page (Module 5) -----
// Larkspur filed LL/2026/802 late: it was missing in November's GSTR-2B and
// shows up in December's, so November's report counts it as resolved.
const DEC_2B: Doc[] = [
  { key: "A", no: "ZPH/26-27/0388", date: "04-12-2026", taxable: 21_000, rate: 18 },
  { key: "F", no: "OE/4521", date: "09-12-2026", taxable: 14_200, rate: 18 },
  { key: "N", no: "NTM-5101", date: "15-12-2026", taxable: 9_800, rate: 18 },
  { key: "I", no: "LL/2026/802", date: "22-11-2026", taxable: 8_500, rate: 18 }, // November bill, filed in December
];
// the December books: the three December bills (LL/2026/802 is in November's books)
const DEC_BOOKS: Bill[] = DEC_2B.filter((doc) => doc.key !== "I").map((doc) => fromDoc(doc));

const gstr2bDecJson = {
  chksum: "demo-file-not-a-real-checksum",
  data: {
    gstin: CLIENT.gstin,
    rtnprd: "122026",
    version: "1.0",
    gendt: "14-01-2027",
    docdata: {
      b2b: [...new Set(DEC_2B.map((doc) => doc.key))].map((key) => ({
        ctin: S[key].gstin,
        trdnm: S[key].name,
        supfildt: "11-01-2027",
        supprd: "122026",
        inv: DEC_2B.filter((doc) => doc.key === key).map(docJson),
      })),
    },
  },
};

mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, "gstr2b-nov-2026.json"), `${JSON.stringify(gstr2bJson, null, 2)}\n`);
writeFileSync(join(OUT, "gstr2b-nov-2026.xlsx"), await gstr2bExcel());
writeFileSync(join(OUT, "purchase-register-nov-2026.xlsx"), await registerExcel());
writeFileSync(join(OUT, "purchase-register-nov-2026.csv"), registerCsv());
writeFileSync(join(OUT, "gstr2b-dec-2026.json"), `${JSON.stringify(gstr2bDecJson, null, 2)}\n`);
writeFileSync(join(OUT, "purchase-register-dec-2026.csv"), registerCsv(DEC_BOOKS, "1-Dec-2026 to 31-Dec-2026", 0));
console.log(`Wrote 6 sample files to ${OUT}`);
console.log(`GSTR-2B: ${GSTR2B.length} documents; purchase register: ${BOOKS.length} bills`);
console.log("Suppliers:", Object.entries(S).map(([k, s]) => `${k} ${s.gstin} ${s.name}`).join("\n  "));
