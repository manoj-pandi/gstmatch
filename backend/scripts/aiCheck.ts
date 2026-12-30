import { readFileSync } from "node:fs";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { env } from "../src/config/env.js";
import { assessBill } from "../src/modules/bills/confidence.js";
import { aiModelName, BillReadError, readBillWithAi } from "../src/modules/bills/gemini.js";
import { BILL_FIELD_KEYS, type BillField, FIELD_LABELS, type ReadFields } from "../src/modules/bills/schema.js";

// The honest accuracy number for AI bill reading: runs the REAL Gemini reading
// (the same code the app uses) on the fake bills in samples/bills/ and compares
// every field with truth.json. Nothing is tuned to these answers.
// Needs GEMINI_API_KEY in backend/.env (free tier). Run: npm run ai-check

const DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "samples", "bills");
const MIME: Record<string, string> = { ".pdf": "application/pdf", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp" };
const GAP_MS = 4000; // stay well inside the free tier's requests per minute

type Truth = { client: { gstin: string }; month: string; bills: { file: string; case: string; fields: Record<BillField, string> }[] };

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

// how the app itself compares: exact for numbers, dates, GSTINs and invoice
// numbers; names ignore case and spacing; place of supply only needs the state
const same = (key: BillField, got: string | null, truth: string) => {
  if (got === null) return false;
  const loose = (text: string) => text.toLowerCase().replace(/[.,]/g, "").replace(/\s+/g, " ").trim();
  if (key === "supplierName") return loose(got) === loose(truth);
  if (key === "placeOfSupply") return loose(got).includes(loose(truth)) || /^27\b/.test(got.trim());
  return got.trim() === truth;
};

// the same retry rule as the job: retry what can get better, a few times
const readWithRetry = async (data: Buffer, mimeType: string) => {
  for (let attempt = 1; ; attempt++) {
    try {
      return await readBillWithAi(data, mimeType);
    } catch (error) {
      const retryable = error instanceof BillReadError && error.retryable;
      if (!retryable || attempt === 4) throw error;
      const wait = 15_000 * attempt;
      console.log(`   (${(error as Error).message} Waiting ${wait / 1000}s.)`);
      await sleep(wait);
    }
  }
};

const pad = (text: string | number, width: number) => String(text).padEnd(width);

const main = async () => {
  if (!env.GEMINI_API_KEY) {
    console.log("GEMINI_API_KEY isn't set in backend/.env, so nothing was sent to Gemini.");
    console.log("Add a free key from https://aistudio.google.com/apikey and run npm run ai-check again.");
    return;
  }
  const truth = JSON.parse(readFileSync(join(DIR, "truth.json"), "utf8")) as Truth;
  console.log(`AI check: ${truth.bills.length} fake bills, model ${aiModelName()}, ${new Date().toISOString().slice(0, 10)}\n`);

  type Tally = { correct: number; wrong: number; wrongFlagged: number; correctFlagged: number };
  const byField = Object.fromEntries(BILL_FIELD_KEYS.map((key) => [key, { correct: 0, wrong: 0, wrongFlagged: 0, correctFlagged: 0 }])) as Record<BillField, Tally>;
  let toReview = 0;
  let unreadable = 0;

  for (const [index, bill] of truth.bills.entries()) {
    if (index > 0) await sleep(GAP_MS);
    const data = readFileSync(join(DIR, bill.file));
    let fields: ReadFields;
    let needsReview: boolean;
    try {
      const answer = await readWithRetry(data, MIME[extname(bill.file).toLowerCase()]);
      if (!answer.isBill) throw new BillReadError("The AI said this isn't a bill.", false);
      ({ fields, needsReview } = assessBill(answer, { month: truth.month, clientGstin: truth.client.gstin }));
    } catch (error) {
      // a bill the app couldn't read goes to Review with every field to type in
      unreadable += 1;
      toReview += 1;
      console.log(`✗ ${bill.file}: couldn't read (${(error as Error).message})`);
      for (const key of BILL_FIELD_KEYS) {
        byField[key].wrong += 1;
        byField[key].wrongFlagged += 1;
      }
      continue;
    }
    if (needsReview) toReview += 1;

    const notes: string[] = [];
    for (const key of BILL_FIELD_KEYS) {
      const got = fields[key];
      const flagged = got.confidence !== "high";
      const tally = byField[key];
      if (same(key, got.value, bill.fields[key])) {
        tally.correct += 1;
        if (flagged) tally.correctFlagged += 1;
      } else {
        tally.wrong += 1;
        if (flagged) tally.wrongFlagged += 1;
        notes.push(`${FIELD_LABELS[key]} read “${got.value ?? "—"}”, is “${bill.fields[key]}”${flagged ? ` (flagged ${got.confidence})` : " (NOT flagged)"}`);
      }
    }
    const flaggedFields = BILL_FIELD_KEYS.filter((key) => fields[key].confidence !== "high").map((key) => `${FIELD_LABELS[key]} ${fields[key].confidence}`);
    console.log(`${notes.length === 0 ? "✓" : "•"} ${bill.file}: ${needsReview ? "to Review" : "checked automatically"}${flaggedFields.length ? ` · flagged: ${flaggedFields.join(", ")}` : ""}`);
    for (const note of notes) console.log(`   ${note}`);
  }

  console.log(`\n${pad("Field", 18)}${pad("Correct", 9)}${pad("Wrong", 7)}${pad("Wrong, flagged", 16)}Correct, flagged`);
  let correct = 0;
  let wrong = 0;
  let wrongFlagged = 0;
  for (const key of BILL_FIELD_KEYS) {
    const tally = byField[key];
    correct += tally.correct;
    wrong += tally.wrong;
    wrongFlagged += tally.wrongFlagged;
    console.log(`${pad(FIELD_LABELS[key], 18)}${pad(tally.correct, 9)}${pad(tally.wrong, 7)}${pad(tally.wrongFlagged, 16)}${tally.correctFlagged}`);
  }
  const total = correct + wrong;
  console.log(`\n${correct} of ${total} fields correct (${Math.round((correct / total) * 100)}%); ${wrongFlagged} of the ${wrong} wrong ones were flagged for review.`);
  console.log(`${toReview} of ${truth.bills.length} bills went to Review${unreadable ? ` (${unreadable} couldn't be read)` : ""}.`);
};

await main();
