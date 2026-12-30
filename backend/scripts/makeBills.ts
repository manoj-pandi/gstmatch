import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { gstinCheckChar } from "../src/lib/gstin.js";
import { makePdf, type PdfText } from "./simplePdf.js";

// Builds samples/bills/: 10 FAKE bills for AI reading (Module 6) and the truth
// behind them (truth.json), for `npm run ai-check`.
// Every business is made up; GSTINs have a valid check digit but PANs starting
// "ZZ", so they can't belong to anyone. Run: npm run bills

const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "samples", "bills");
const CLIENT = { name: "Acme Traders", gstin: "27AAPFU0939F1ZV", address: "Plot 14, MIDC Bhosari, Pune 411026" };
const STATE_NAMES: Record<string, string> = { "07": "Delhi", "24": "Gujarat", "27": "Maharashtra", "29": "Karnataka", "33": "Tamil Nadu" };

const gstin = (state: string, pan: string) => `${state}${pan}1Z${gstinCheckChar(`${state}${pan}1Z`)}`;

type Item = { desc: string; hsn: string; qty: number; rate: number };
type Look = "clean" | "smudge" | "rotated" | "blurry" | "faded";
type Bill = {
  file: string;
  supplier: string;
  gstin: string;
  address: string;
  invoiceNo: string;
  date: string; // dd/mm/yyyy, as printed
  items: Item[];
  gstRate: number;
  cess?: number; // rupees
  printedTotal?: number; // rupees, when the bill's own total is wrong
  pages?: 1 | 2;
  look: Look;
  format: "pdf" | "png" | "jpg" | "webp";
  case: string;
};

const BILLS: Bill[] = [
  {
    file: "01-kestral-KPF-3321.pdf",
    supplier: "Kestral Pipes & Fittings",
    gstin: gstin("27", "ZZHFK8008S"),
    address: "Shed 7, Chakan Industrial Area, Pune 410501",
    invoiceNo: "KPF-3321",
    date: "14/11/2026",
    items: [{ desc: "PVC pipe 4 inch, 6 m", hsn: "3917", qty: 70, rate: 270 }],
    gstRate: 18,
    look: "clean",
    format: "pdf",
    case: "Clean PDF. In the November 2B but not in the register: it turns 'only in 2B' into a match.",
  },
  {
    file: "02-novaloom-NT-5530.pdf",
    supplier: "Novaloom Textiles",
    gstin: gstin("27", "ZZDFN4004N"),
    address: "Gala 22, Bhiwandi Textile Park, Thane 421302",
    invoiceNo: "NT/26-27/5530",
    date: "06/11/2026",
    items: [
      { desc: "Cotton drill fabric", hsn: "5208", qty: 120, rate: 145 },
      { desc: "Polyester lining", hsn: "5407", qty: 80, rate: 62.5 },
    ],
    gstRate: 5,
    look: "clean",
    format: "pdf",
    case: "Clean PDF, two items, 5% GST.",
  },
  {
    file: "03-ironvale-IF-2290-igst.pdf",
    supplier: "Ironvale Fasteners",
    gstin: gstin("07", "ZZKFI1111V"),
    address: "B-41, Okhla Phase II, New Delhi 110020",
    invoiceNo: "IF-2290",
    date: "19/11/2026",
    items: [
      { desc: "Hex bolt M12 x 50 (box of 100)", hsn: "7318", qty: 12, rate: 1180 },
      { desc: "Spring washer M12 (box of 200)", hsn: "7318", qty: 6, rate: 420 },
    ],
    gstRate: 18,
    look: "clean",
    format: "pdf",
    case: "Supplier in Delhi: IGST, not CGST + SGST.",
  },
  {
    file: "04-pinecrest-PC-0871-wrong-total.pdf",
    supplier: "Pinecrest Packaging",
    gstin: gstin("27", "ZZJCP1010U"),
    address: "Unit 3, Wagle Estate, Thane 400604",
    invoiceNo: "PC-0871",
    date: "21/11/2026",
    items: [{ desc: "Corrugated box 5-ply", hsn: "4819", qty: 400, rate: 18.5 }],
    gstRate: 12,
    printedTotal: 8388,
    look: "clean",
    format: "pdf",
    case: "The bill's own total is ₹100 too high (8,288 is right). The AI should read 8,388; the total check flags it Low.",
  },
  {
    file: "05-glimmer-GGW-4417-smudged.png",
    supplier: "Glimmer Glass Works",
    gstin: gstin("27", "ZZMCG1313X"),
    address: "88 Lal Baug Road, Mumbai 400012",
    invoiceNo: "GGW/4417",
    date: "09/11/2026",
    items: [{ desc: "Toughened glass 8 mm (sq ft)", hsn: "7007", qty: 150, rate: 96 }],
    gstRate: 18,
    look: "smudge",
    format: "png",
    case: "Photo-like PNG with an ink smudge over the end of the invoice number.",
  },
  {
    file: "06-northwind-NTM-1186-rotated.png",
    supplier: "Northwind Tools Mart",
    gstin: gstin("27", "ZZNFN1414Y"),
    address: "Shop 5, Lamington Road, Mumbai 400007",
    invoiceNo: "NTM-1186",
    date: "12/11/2026",
    items: [
      { desc: "Angle grinder 4 inch", hsn: "8467", qty: 4, rate: 2350 },
      { desc: "Cutting disc 4 inch (pack of 10)", hsn: "6804", qty: 10, rate: 180 },
    ],
    gstRate: 18,
    look: "rotated",
    format: "png",
    case: "Photo-like PNG, turned about 4 degrees and slightly blurred.",
  },
  {
    file: "07-tamarind-TOS-7702-blurry.jpg",
    supplier: "Tamarind Office Supplies",
    gstin: gstin("27", "ZZOFT1515Z"),
    address: "14 FC Road, Shivajinagar, Pune 411005",
    invoiceNo: "TOS-7702",
    date: "25/11/2026",
    items: [
      { desc: "A4 copier paper 75 gsm (ream)", hsn: "4802", qty: 50, rate: 245 },
      { desc: "Box file", hsn: "4820", qty: 20, rate: 85 },
    ],
    gstRate: 12,
    look: "blurry",
    format: "jpg",
    case: "Blurry JPG on a beige 'paper' background.",
  },
  {
    file: "08-saffronfield-SA-0912-two-pages.pdf",
    supplier: "Saffronfield Agencies",
    gstin: gstin("27", "ZZLFS1212W"),
    address: "201 Mahavir Arcade, Nashik 422002",
    invoiceNo: "SA/0912",
    date: "03/11/2026",
    items: [
      { desc: "Floor cleaner 5 L", hsn: "3402", qty: 24, rate: 410 },
      { desc: "Hand wash 5 L", hsn: "3401", qty: 12, rate: 520 },
      { desc: "Garbage bags large (pack)", hsn: "3923", qty: 40, rate: 95 },
    ],
    gstRate: 18,
    pages: 2,
    look: "clean",
    format: "pdf",
    case: "Two pages: the items on page 1, the tax and total on page 2.",
  },
  {
    file: "09-brightwick-BWC-7904-igst.webp",
    supplier: "Brightwick Cement Co",
    gstin: gstin("29", "ZZCCB3003M"),
    address: "Survey 112, Peenya 2nd Stage, Bengaluru 560058",
    invoiceNo: "BWC-7904",
    date: "17/11/2026",
    items: [{ desc: "OPC 53 grade cement (50 kg bag)", hsn: "2523", qty: 160, rate: 340 }],
    gstRate: 28,
    cess: 0,
    look: "faded",
    format: "webp",
    case: "WEBP, faded print, Karnataka supplier (IGST at 28%).",
  },
  {
    file: "10-velmora-VP-1O05-lookalike.pdf",
    supplier: "Velmora Plywood",
    gstin: gstin("24", "ZZGFV7007R"),
    address: "Plot 9, GIDC Vatva, Ahmedabad 382445",
    invoiceNo: "VP-1O05",
    date: "27/11/2026",
    items: [{ desc: "BWR plywood 18 mm (8x4)", hsn: "4412", qty: 30, rate: 1840 }],
    gstRate: 18,
    look: "clean",
    format: "pdf",
    case: "Invoice number with a capital O between digits (VP-1O05): easy to read as zero.",
  },
];

// ---------- amounts (whole paise, never floats) ----------

const paise = (rupees: number) => Math.round(rupees * 100);
const money = (p: number) => (p / 100).toFixed(2);
const show = (p: number) => (p / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const amountsOf = (bill: Bill) => {
  const taxable = bill.items.reduce((sum, item) => sum + Math.round(item.qty * paise(item.rate)), 0);
  const interState = bill.gstin.slice(0, 2) !== CLIENT.gstin.slice(0, 2);
  const igst = interState ? Math.round((taxable * bill.gstRate) / 100) : 0;
  const half = interState ? 0 : Math.round((taxable * bill.gstRate) / 200);
  const cess = paise(bill.cess ?? 0);
  const total = taxable + igst + half * 2 + cess;
  return { taxable, igst, cgst: half, sgst: half, cess, total, printedTotal: bill.printedTotal ? paise(bill.printedTotal) : total, interState };
};

// ---------- layout: one list of text lines, drawn as PDF or as an image ----------

type Line = { x: number; y: number; text: string; size?: number; bold?: boolean; gray?: number; right?: boolean; tag?: "invoiceNo" };
type Rule = { x1: number; y1: number; x2: number; y2: number };
type Page = { lines: Line[]; rules: Rule[] };

// y counts down from the top of an A4 page (595 x 842 points)
const layout = (bill: Bill): Page[] => {
  const a = amountsOf(bill);
  const pos = bill.gstin.slice(0, 2) === "27" ? "27-Maharashtra" : `27-Maharashtra (inter-state supply from ${STATE_NAMES[bill.gstin.slice(0, 2)]})`;
  const first: Page = { lines: [], rules: [] };
  const add = (page: Page, line: Line) => page.lines.push(line);

  add(first, { x: 40, y: 50, text: bill.supplier.toUpperCase(), size: 18, bold: true });
  add(first, { x: 40, y: 70, text: bill.address, size: 9, gray: 0.3 });
  add(first, { x: 40, y: 84, text: `GSTIN: ${bill.gstin}`, size: 10, bold: true });
  add(first, { x: 555, y: 50, text: "TAX INVOICE", size: 14, bold: true, right: true });
  add(first, { x: 555, y: 70, text: "Original for recipient", size: 8, gray: 0.4, right: true });
  first.rules.push({ x1: 40, y1: 98, x2: 555, y2: 98 });

  add(first, { x: 40, y: 118, text: "Invoice No:", size: 10, gray: 0.3 });
  add(first, { x: 115, y: 118, text: bill.invoiceNo, size: 11, bold: true, tag: "invoiceNo" });
  add(first, { x: 340, y: 118, text: "Invoice Date:", size: 10, gray: 0.3 });
  add(first, { x: 420, y: 118, text: bill.date, size: 11, bold: true });
  add(first, { x: 40, y: 136, text: `Place of supply: ${pos}`, size: 9 });

  add(first, { x: 40, y: 162, text: "Bill to", size: 9, gray: 0.4 });
  add(first, { x: 40, y: 177, text: CLIENT.name, size: 11, bold: true });
  add(first, { x: 40, y: 191, text: CLIENT.address, size: 9 });
  add(first, { x: 40, y: 205, text: `GSTIN: ${CLIENT.gstin}`, size: 9 });

  // items
  const top = 236;
  first.rules.push({ x1: 40, y1: top - 14, x2: 555, y2: top - 14 }, { x1: 40, y1: top + 6, x2: 555, y2: top + 6 });
  for (const [x, text, right] of [[40, "#"], [60, "Description"], [300, "HSN"], [380, "Qty", true], [460, "Rate", true], [555, "Amount", true]] as [number, string, boolean?][]) {
    add(first, { x, y: top, text, size: 9, bold: true, right });
  }
  bill.items.forEach((item, index) => {
    const y = top + 24 + index * 18;
    add(first, { x: 40, y, text: String(index + 1), size: 9 });
    add(first, { x: 60, y, text: item.desc, size: 9 });
    add(first, { x: 300, y, text: item.hsn, size: 9 });
    add(first, { x: 380, y, text: String(item.qty), size: 9, right: true });
    add(first, { x: 460, y, text: show(paise(item.rate)), size: 9, right: true });
    add(first, { x: 555, y, text: show(Math.round(item.qty * paise(item.rate))), size: 9, right: true });
  });
  const itemsEnd = top + 24 + bill.items.length * 18;
  first.rules.push({ x1: 40, y1: itemsEnd - 6, x2: 555, y2: itemsEnd - 6 });

  // totals, on page 1 or (for a 2-page bill) page 2
  const second: Page = { lines: [], rules: [] };
  const totalsPage = bill.pages === 2 ? second : first;
  let y = bill.pages === 2 ? 120 : itemsEnd + 20;
  if (bill.pages === 2) {
    add(first, { x: 555, y: 800, text: "Continued on page 2", size: 9, gray: 0.4, right: true });
    add(second, { x: 40, y: 50, text: `${bill.supplier.toUpperCase()}  ·  Invoice ${bill.invoiceNo}  ·  Page 2 of 2`, size: 10, bold: true });
    second.rules.push({ x1: 40, y1: 64, x2: 555, y2: 64 });
  }
  const row = (label: string, value: number, bold = false) => {
    add(totalsPage, { x: 360, y, text: label, size: bold ? 11 : 10, bold });
    add(totalsPage, { x: 555, y, text: `Rs. ${show(value)}`, size: bold ? 11 : 10, bold, right: true });
    y += bold ? 22 : 17;
  };
  row("Taxable value", a.taxable);
  if (a.interState) row(`IGST @ ${bill.gstRate}%`, a.igst);
  else {
    row(`CGST @ ${bill.gstRate / 2}%`, a.cgst);
    row(`SGST @ ${bill.gstRate / 2}%`, a.sgst);
  }
  if (bill.cess !== undefined) row("Cess", a.cess);
  totalsPage.rules.push({ x1: 360, y1: y - 10, x2: 555, y2: y - 10 });
  y += 4;
  row("Invoice total", a.printedTotal, true);
  add(totalsPage, { x: 40, y: y + 30, text: "Sample bill for GSTMatch demo. Not a real invoice.", size: 8, gray: 0.5 });
  add(totalsPage, { x: 555, y: y + 60, text: `For ${bill.supplier}`, size: 9, right: true });
  add(totalsPage, { x: 555, y: y + 90, text: "Authorised signatory", size: 8, gray: 0.4, right: true });

  return bill.pages === 2 ? [first, second] : [first];
};

// ---------- PDF ----------

// Helvetica widths, roughly, to right-align numbers (good enough for a sample)
const textWidth = (text: string, size: number) => text.length * size * 0.52;

const toPdf = (pages: Page[]) =>
  makePdf(
    pages.map((page) => ({
      texts: page.lines.map(
        (line): PdfText => ({
          x: line.right ? line.x - textWidth(line.text, line.size ?? 10) : line.x,
          y: 842 - line.y,
          text: line.text,
          size: line.size,
          bold: line.bold,
          gray: line.gray,
        }),
      ),
      lines: page.rules.map((rule) => ({ x1: rule.x1, y1: 842 - rule.y1, x2: rule.x2, y2: 842 - rule.y2 })),
    })),
  );

// ---------- image ----------

const escapeXml = (text: string) => text.replace(/[<>&"]/g, (char) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" })[char] ?? char);

const toImage = async (page: Page, bill: Bill) => {
  const scale = 1.6;
  const width = Math.round(595 * scale);
  const height = Math.round(620 * scale);
  const paper = bill.look === "blurry" ? "#f3ead8" : bill.look === "faded" ? "#fbfaf6" : "#ffffff";
  const ink = bill.look === "faded" ? "#6b6b6b" : "#1a1a1a";
  const parts: string[] = [`<rect width="100%" height="100%" fill="${paper}"/>`];
  for (const rule of page.rules) parts.push(`<line x1="${rule.x1}" y1="${rule.y1}" x2="${rule.x2}" y2="${rule.y2}" stroke="${ink}" stroke-width="0.8"/>`);
  for (const line of page.lines) {
    const gray = line.gray ? `fill-opacity="${1 - line.gray * 0.8}"` : "";
    parts.push(
      `<text x="${line.x}" y="${line.y}" font-family="Arial, Helvetica, sans-serif" font-size="${line.size ?? 10}" font-weight="${line.bold ? 700 : 400}" fill="${ink}" ${gray} text-anchor="${line.right ? "end" : "start"}">${escapeXml(line.text)}</text>`,
    );
    // an ink smudge over the last characters of the invoice number
    if (line.tag === "invoiceNo" && bill.look === "smudge") {
      const end = line.x + textWidth(line.text, line.size ?? 10);
      parts.push(`<ellipse cx="${end - 6}" cy="${line.y - 4}" rx="11" ry="7" fill="#3a3a5a" fill-opacity="0.55"/>`);
    }
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 595 620">${parts.join("")}</svg>`;
  let image = sharp(Buffer.from(svg)).flatten({ background: paper });
  if (bill.look === "rotated") image = sharp(await image.png().toBuffer()).rotate(4, { background: "#d9d6cf" }).blur(0.8);
  if (bill.look === "blurry") image = image.blur(1.6);
  if (bill.look === "smudge") image = image.blur(0.5);
  if (bill.format === "jpg") return image.jpeg({ quality: 70 }).toBuffer();
  if (bill.format === "webp") return image.webp({ quality: 75 }).toBuffer();
  return image.png().toBuffer();
};

// ---------- truth ----------

const isoOf = (date: string) => date.split("/").reverse().join("-");

const truthOf = (bill: Bill) => {
  const a = amountsOf(bill);
  return {
    file: bill.file,
    case: bill.case,
    fields: {
      supplierName: bill.supplier,
      supplierGstin: bill.gstin,
      invoiceNo: bill.invoiceNo,
      invoiceDate: isoOf(bill.date),
      taxableValue: money(a.taxable),
      igst: money(a.igst),
      cgst: money(a.cgst),
      sgst: money(a.sgst),
      cess: money(a.cess),
      // what the bill shows (Pinecrest's own total is wrong on purpose)
      total: money(a.printedTotal),
      placeOfSupply: "Maharashtra",
    },
  };
};

const main = async () => {
  mkdirSync(OUT, { recursive: true });
  for (const bill of BILLS) {
    const pages = layout(bill);
    const bytes = bill.format === "pdf" ? toPdf(pages) : await toImage(pages[0], bill);
    writeFileSync(join(OUT, bill.file), bytes);
    console.log(`${bill.file}  ${(bytes.length / 1024).toFixed(0)} KB`);
  }
  const truth = { client: { name: CLIENT.name, gstin: CLIENT.gstin }, month: "2026-11", bills: BILLS.map(truthOf) };
  writeFileSync(join(OUT, "truth.json"), `${JSON.stringify(truth, null, 2)}\n`);
  console.log(`truth.json  ${BILLS.length} bills`);
};

await main();
