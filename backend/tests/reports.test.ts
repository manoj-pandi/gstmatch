import ExcelJS from "exceljs";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FakeDb } from "./helpers/fakeDb.js";
import { sample } from "./helpers/files.js";

vi.mock("../src/db.js", async () => {
  const { createFakeDb } = await import("./helpers/fakeDb.js");
  return { db: createFakeDb(), isDbUp: vi.fn().mockResolvedValue(true) };
});
vi.mock("../src/lib/email.js", () => ({ sendEmail: vi.fn().mockResolvedValue(undefined) }));
// pg-boss is mocked: the tests run the worker (processRun) themselves
vi.mock("../src/modules/matching/queue.js", () => ({
  sendMatchJob: vi.fn().mockResolvedValue("job-1"),
  startQueue: vi.fn(),
  stopQueue: vi.fn(),
  MATCH_RETRY_LIMIT: 1,
}));

const { app } = await import("../src/app.js");
const { db } = (await import("../src/db.js")) as unknown as { db: FakeDb };
const { processRun } = await import("../src/modules/matching/service.js");
const { safeText, reportFileName, INR_FORMAT } = await import("../src/modules/reports/excel.js");

const ACME = { name: "Acme Traders", gstin: "27AAPFU0939F1ZV" };
const NO_SUCH_ID = "00000000-0000-4000-8000-000000000000";
const SAMPLE_MAPPING = { supplierGstin: 2, supplierName: 1, invoiceNo: 3, invoiceDate: 4, taxableValue: 5, igst: 6, cgst: 7, sgst: 8, cess: 9, total: 10 };

type Agent = ReturnType<typeof request.agent>;

const loggedIn = async (email = "ravi@example.in", role: "accountant" | "owner" = "accountant") => {
  const agent = request.agent(app);
  await agent.post("/api/auth/signup").send({ role, email, password: "correct-horse-battery" });
  // the display name the shared page shows (set in the account, not at signup)
  const user = db.user.rows.find((row) => row.email === email);
  if (user) user.name = "Ravi Kumar";
  return agent;
};

const addPurchase = async (agent: Agent, periodId: string, name: string) => {
  const staged = (await agent.post(`/api/periods/${periodId}/purchase-files`).attach("file", sample(name), name)).body;
  await agent.post(`/api/purchase-files/${staged.file.id}/mapping`).send({ mapping: staged.mapping ?? SAMPLE_MAPPING });
};

const matchMonth = async (agent: Agent, clientId: string, month: string, gstr2b: string, registers: string[]) => {
  const periodId = (await agent.post(`/api/clients/${clientId}/periods`).send({ month })).body.period.id as string;
  await agent.post(`/api/periods/${periodId}/gstr2b`).attach("file", sample(gstr2b), gstr2b);
  for (const register of registers) await addPurchase(agent, periodId, register);
  await agent.post(`/api/periods/${periodId}/match`).send({});
  await processRun(db.matchRun.rows.at(-1)?.id as string);
  return periodId;
};

// the November sample matched; `both` uploads the register as Excel AND CSV (24 duplicates)
const novemberReport = async ({ email, both = false, role }: { email?: string; both?: boolean; role?: "accountant" | "owner" } = {}) => {
  const agent = await loggedIn(email, role);
  const clientId = (await agent.post("/api/clients").send(ACME)).body.client.id as string;
  const registers = both ? ["purchase-register-nov-2026.xlsx", "purchase-register-nov-2026.csv"] : ["purchase-register-nov-2026.xlsx"];
  const periodId = await matchMonth(agent, clientId, "2026-11", "gstr2b-nov-2026.json", registers);
  return { agent, clientId, periodId };
};

const results = async (agent: Agent, periodId: string, query = "") => (await agent.get(`/api/periods/${periodId}/results${query}`)).body;
type Row = { invoiceNo: string | null; bucket: string; amountAtRisk: number; supplierName: string | null; invoiceDate: string | null; resolvedIn: string | null; counted: boolean };

// read a streamed .xlsx response into a workbook
const download = async (agent: Agent, periodId: string) => {
  const res = await agent
    .get(`/api/periods/${periodId}/report.xlsx`)
    .buffer(true)
    .parse((response, done) => {
      const parts: Buffer[] = [];
      response.on("data", (part: Buffer) => parts.push(part));
      response.on("end", () => done(null, Buffer.concat(parts)));
    });
  return res;
};
const loadBook = async (body: Buffer) => {
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(body as unknown as ArrayBuffer);
  return book;
};

beforeEach(() => db.reset());

describe("logged out", () => {
  it.each([
    `/api/periods/${NO_SUCH_ID}/results`,
    `/api/periods/${NO_SUCH_ID}/supplier-messages`,
    `/api/periods/${NO_SUCH_ID}/client-view`,
    `/api/periods/${NO_SUCH_ID}/report.xlsx`,
    `/api/periods/${NO_SUCH_ID}/share`,
    `/api/clients/${NO_SUCH_ID}/reports`,
  ])("GET %s answers 401", async (path) => {
    const res = await request(app).get(path);
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: expect.any(String) });
  });

  it("can't create or stop a share link", async () => {
    expect((await request(app).post(`/api/periods/${NO_SUCH_ID}/share`)).status).toBe(401);
    expect((await request(app).delete(`/api/periods/${NO_SUCH_ID}/share`)).status).toBe(401);
  });
});

describe("another user's month answers 404 everywhere", () => {
  it("results, messages, client view, Excel, share and the reports list", async () => {
    const { periodId, clientId } = await novemberReport();
    const other = await loggedIn("someone@else.in");
    const paths = [
      `/api/periods/${periodId}/results`,
      `/api/periods/${periodId}/supplier-messages`,
      `/api/periods/${periodId}/client-view`,
      `/api/periods/${periodId}/report.xlsx`,
      `/api/periods/${periodId}/share`,
      `/api/clients/${clientId}/reports`,
    ];
    for (const path of paths) {
      const res = await other.get(path);
      expect(res.status, path).toBe(404);
      expect(res.body.error).toEqual(expect.any(String));
    }
    expect((await other.post(`/api/periods/${periodId}/share`)).status).toBe(404);
    expect((await other.delete(`/api/periods/${periodId}/share`)).status).toBe(404);
    expect(db.shareLink.rows).toHaveLength(0);
  });
});

describe("results: tabs, search, sort, filters", () => {
  it("leaves duplicates out of All and lists them in their own tab", async () => {
    const { agent, periodId } = await novemberReport({ both: true });
    const all = await results(agent, periodId);
    expect(all.tabCounts).toEqual({ all: 25, matched: 18, mismatch: 1, missing_in_2b: 5, only_in_2b: 1, duplicates: 24 });
    expect(all.total).toBe(25);
    expect(all.results.every((row: Row) => row.counted)).toBe(true);

    const duplicates = await results(agent, periodId, "?tab=duplicates");
    expect(duplicates.total).toBe(24);
    expect(duplicates.results).toHaveLength(24);
    expect(duplicates.results.every((row: Row) => !row.counted)).toBe(true);
  });

  it("gives each row the GSTR-2B date next to the bill date", async () => {
    const { agent, periodId } = await novemberReport();
    const { results: rows } = await results(agent, periodId, "?sort=order");
    const byNo = (no: string) => rows.find((row: Row & { invoiceNo: string | null }) => row.invoiceNo === no);
    // matched: both sides are known
    expect(byNo("PP-0998")).toMatchObject({ bucket: "matched", invoiceDate: "2026-10-28", portalDate: "2026-10-28" });
    // missing in 2B: there is no 2B side
    expect(byNo("LL/2026/771")).toMatchObject({ bucket: "missing_in_2b", portalDate: null });
    // only in 2B: the date is the 2B invoice's own
    expect(byNo("KPF-3321")).toMatchObject({ bucket: "only_in_2b", invoiceDate: "2026-11-14", portalDate: "2026-11-14" });
  });

  it("the card numbers ignore duplicates", async () => {
    const { agent, periodId } = await novemberReport({ both: true });
    const { report, totals } = await results(agent, periodId);
    expect(report).toMatchObject({ billsInBooks: 24, aiBills: 0, excelBills: 24, atRiskNow: 9864, suppliersToMessage: 5, resolvedCount: 0 });
    expect(totals).toMatchObject({ safeToClaim: 196155, atRisk: 9864 });
  });

  it("sorts by amount at risk by default, then by date or supplier", async () => {
    const { agent, periodId } = await novemberReport();
    const risky = await results(agent, periodId, "?tab=missing_in_2b");
    const amounts = risky.results.map((row: Row) => row.amountAtRisk);
    expect(amounts).toEqual([...amounts].sort((a, b) => b - a));
    expect(risky.query.sort).toBe("risk");

    const byDate = (await results(agent, periodId, "?sort=date")).results.map((row: Row) => row.invoiceDate).filter(Boolean);
    expect(byDate).toEqual([...byDate].sort().reverse());

    const bySupplier = (await results(agent, periodId, "?sort=supplier")).results.map((row: Row) => row.supplierName).filter(Boolean);
    expect(bySupplier).toEqual([...bySupplier].sort((a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)));
  });

  it("searches supplier name, GSTIN and invoice number, case-insensitive", async () => {
    const { agent, periodId } = await novemberReport();
    expect((await results(agent, periodId, "?q=larkspur")).results.map((row: Row) => row.invoiceNo).sort()).toEqual(["LL/2026/771", "LL/2026/802"]);
    expect((await results(agent, periodId, "?q=27zzifl9009t1zb")).total).toBe(2);
    expect((await results(agent, periodId, "?q=nt/1189")).results.map((row: Row) => row.invoiceNo)).toEqual(["NT/1189"]);
    const search = await results(agent, periodId, "?q=larkspur");
    expect(search.tabCounts).toMatchObject({ all: 2, missing_in_2b: 2, matched: 0 });
  });

  it("filters by flags", async () => {
    const { agent, periodId } = await novemberReport();
    expect((await results(agent, periodId, "?flags=rounding")).results.map((row: Row) => row.invoiceNo)).toEqual(["NT/1189"]);
    expect((await results(agent, periodId, "?flags=earlier")).results.map((row: Row) => row.invoiceNo)).toEqual(["PP-0998"]);
    expect((await results(agent, periodId, "?flags=itc")).results.map((row: Row) => row.invoiceNo)).toEqual(["SA/889"]);
    // check by eye: medium confidence (98 vs 0098), the amended bill, the bad GSTIN and the bill with no number
    const check = (await results(agent, periodId, "?flags=check")).results.map((row: Row) => row.invoiceNo ?? "(none)");
    expect(check).toEqual(expect.arrayContaining(["98", "GG/1102A", "TOS-404", "(none)"]));
    // two filters narrow together
    expect((await results(agent, periodId, "?flags=rounding,itc")).total).toBe(0);
  });

  it("rejects a bad tab, sort or filter", async () => {
    const { agent, periodId } = await novemberReport();
    for (const query of ["?tab=nope", "?sort=price", "?flags=rounding,bogus", "?page=0"]) {
      const res = await agent.get(`/api/periods/${periodId}/results${query}`);
      expect(res.status, query).toBe(400);
      expect(res.body.error).toEqual(expect.any(String));
    }
  });

  it("pages 25 at a time", async () => {
    const { agent, periodId } = await novemberReport({ both: true });
    const page1 = await results(agent, periodId, "?tab=duplicates");
    expect(page1).toMatchObject({ page: 1, pageSize: 25, pages: 1, total: 24 });
    const runId = db.matchRun.rows[0].id;
    for (let n = 0; n < 30; n++) db.matchResult.rows.push({ ...db.matchResult.rows[0], id: `extra-${n}`, runId, sortOrder: 500 + n, counted: true });
    const page3 = await results(agent, periodId, "?page=3");
    expect(page3).toMatchObject({ page: 3, pages: 3, total: 55 });
    expect(page3.results).toHaveLength(5);
  });
});

describe("supplier messages", () => {
  it("one message per supplier, covering all their bills, signed with the client's name and GSTIN", async () => {
    const { agent, periodId } = await novemberReport();
    const res = await agent.get(`/api/periods/${periodId}/supplier-messages`);
    expect(res.status).toBe(200);
    const suppliers = res.body.suppliers as { supplierName: string; issues: unknown[]; message: string; subject: string; amountAtRisk: number }[];
    // Tarnell (mismatch), Larkspur (2 missing), Glimmer (amended), Tamarind (bad GSTIN), Zentrix (no number)
    expect(suppliers.map((supplier) => supplier.supplierName).sort()).toEqual(
      ["Glimmer Glass Works", "Larkspur Logistics", "Tamarind Office Supplies", "Tarnell Hardware Supply", "Zentrix Paint House"].sort(),
    );
    const larkspur = suppliers.find((supplier) => supplier.supplierName === "Larkspur Logistics");
    expect(larkspur?.issues).toHaveLength(2);
    expect(larkspur?.message).toContain("LL/2026/771");
    expect(larkspur?.message).toContain("LL/2026/802");
    expect(larkspur?.message).toMatch(/Thank you,\nAcme Traders\nGSTIN 27AAPFU0939F1ZV$/);
    expect(larkspur?.subject).toBe("GST invoices to check – Acme Traders – November 2026");
    // biggest amount at risk first
    const amounts = suppliers.map((supplier) => supplier.amountAtRisk);
    expect(amounts).toEqual([...amounts].sort((a, b) => b - a));
    // never claims what we can't check
    for (const supplier of suppliers) expect(supplier.message.toLowerCase()).not.toContain("cancel");
  });
});

describe("Excel download", () => {
  it("has the four sheets, and the totals match the report", async () => {
    const { agent, periodId } = await novemberReport({ both: true });
    const res = await download(agent, periodId);
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("spreadsheetml");
    expect(res.headers["content-disposition"]).toBe('attachment; filename="GSTMatch_Acme_Traders_2026-11.xlsx"');

    const book = await loadBook(res.body);
    expect(book.worksheets.map((sheet) => sheet.name)).toEqual(["Summary", "All results", "Supplier messages", "Duplicates"]);

    const summary = book.getWorksheet("Summary");
    const valueOf = (label: string) => {
      let found: unknown;
      summary?.eachRow((row) => {
        if (row.getCell(1).value === label) found = row.getCell(2).value;
      });
      return found;
    };
    expect(valueOf("Client")).toBe("Acme Traders");
    expect(valueOf("GSTIN")).toBe("27AAPFU0939F1ZV");
    expect(valueOf("Month")).toBe("November 2026");
    expect(valueOf("Safe to claim")).toBe(196155);
    expect(valueOf("Credit at risk now")).toBe(9864);
    expect(valueOf("Matched")).toBe(18);
    expect(valueOf("Duplicates counted once")).toBe(24);

    const all = book.getWorksheet("All results");
    expect(all?.rowCount).toBe(1 + 25);
    expect(all?.getRow(1).getCell(1).value).toBe("Status");
    expect(all?.views[0]).toMatchObject({ state: "frozen", ySplit: 1 });
    // money is a number with the ₹ format; dates are real dates
    const firstData = all?.getRow(2);
    expect(typeof firstData?.getCell(6).value).toBe("number");
    // exceljs drops the format's backslashes when it READS a file (the written XML keeps them)
    expect(firstData?.getCell(6).numFmt).toBe(INR_FORMAT.replace(/\\/g, ""));
    expect(firstData?.getCell(5).value).toBeInstanceOf(Date);

    expect(book.getWorksheet("Duplicates")?.rowCount).toBe(1 + 24);
    expect(book.getWorksheet("Supplier messages")?.rowCount).toBe(1 + 5);
  });

  it("writes text that looks like a formula as plain text", async () => {
    const { agent, periodId } = await novemberReport();
    const row = db.matchResult.rows.find((result) => result.invoiceNo === "LL/2026/771");
    if (!row) throw new Error("sample row missing");
    row.supplierName = '=HYPERLINK("http://evil.example","Click")';
    row.invoiceNo = "+cmd|' /C calc'!A0";
    const book = await loadBook((await download(agent, periodId)).body);
    const cells: unknown[] = [];
    book.getWorksheet("All results")?.eachRow((sheetRow) => sheetRow.eachCell((cell) => cells.push(cell.value)));
    // no cell is a formula, and the risky text starts with an apostrophe
    expect(cells.some((value) => typeof value === "object" && value !== null && "formula" in value)).toBe(false);
    expect(cells).toContain(`'=HYPERLINK("http://evil.example","Click")`);
    expect(cells).toContain("'+cmd|' /C calc'!A0");
  });

  it("is only for the owner, and only after matching", async () => {
    const agent = await loggedIn();
    const clientId = (await agent.post("/api/clients").send(ACME)).body.client.id;
    const periodId = (await agent.post(`/api/clients/${clientId}/periods`).send({ month: "2026-11" })).body.period.id;
    const res = await agent.get(`/api/periods/${periodId}/report.xlsx`);
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: "Matching hasn’t finished for this month yet." });
  });
});

describe("formula injection guard", () => {
  it.each([
    ["=SUM(A1:A2)", "'=SUM(A1:A2)"],
    ["+91 98765", "'+91 98765"],
    ["-5+3", "'-5+3"],
    ["@SUM(1)", "'@SUM(1)"],
    ["\tTabbed", "'\tTabbed"],
    ["\rReturn", "'\rReturn"],
    ["  =1+1", "'  =1+1"],
  ])("%j becomes %j", (input, output) => {
    expect(safeText(input)).toBe(output);
  });

  it("leaves normal text alone", () => {
    expect(safeText("INV/2026/001")).toBe("INV/2026/001");
    expect(safeText("Acme Traders")).toBe("Acme Traders");
    expect(safeText(null)).toBeNull();
  });

  it("makes a safe file name", () => {
    expect(reportFileName("Sri Murugan & Sons / Hardware", "2026-11")).toBe("GSTMatch_Sri_Murugan_Sons_Hardware_2026-11.xlsx");
    expect(reportFileName("../../etc", "2026-11")).toBe("GSTMatch_etc_2026-11.xlsx");
  });
});

describe("carry-forward across months", () => {
  it("a November bill missing in 2B that shows up in December's GSTR-2B is resolved", async () => {
    const { agent, clientId, periodId: november } = await novemberReport();
    const december = await matchMonth(agent, clientId, "2026-12", "gstr2b-dec-2026.json", ["purchase-register-dec-2026.csv"]);

    const nov = await results(agent, november, "?tab=missing_in_2b");
    const late = nov.results.find((row: Row) => row.invoiceNo === "LL/2026/802");
    expect(late.resolvedIn).toBe("December 2026");
    expect(nov.results.find((row: Row) => row.invoiceNo === "LL/2026/771").resolvedIn).toBeNull();
    // ₹9,864 at risk minus LL/2026/802's ₹1,530 GST
    expect(nov.report).toMatchObject({ atRiskNow: 8334, resolvedAmount: 1530, resolvedCount: 1 });
    // the matched totals themselves are never rewritten
    expect(nov.totals.atRisk).toBe(9864);

    // its supplier message no longer asks about the resolved bill
    const messages = (await agent.get(`/api/periods/${november}/supplier-messages`)).body;
    const larkspur = messages.suppliers.find((supplier: { supplierName: string }) => supplier.supplierName === "Larkspur Logistics");
    expect(larkspur.message).toContain("LL/2026/771");
    expect(larkspur.message).not.toContain("LL/2026/802");

    const dec = await results(agent, december);
    expect(dec.tabCounts).toMatchObject({ matched: 3, mismatch: 0, missing_in_2b: 0, only_in_2b: 1 });

    const list = (await agent.get(`/api/clients/${clientId}/reports`)).body;
    expect(list.months.map((row: { month: string }) => row.month)).toEqual(["2026-12", "2026-11"]);
    const novRow = list.months[1];
    expect(novRow).toMatchObject({
      status: "needs_action",
      statusLabel: "Waiting on 5 suppliers",
      atRiskMatched: 9864,
      atRiskNow: 8334,
      resolvedAmount: 1530,
      resolvedIn: ["December 2026"],
      bills: 24,
      matched: 18,
    });
    // nothing at risk in December, but one invoice to find in the books
    expect(list.months[0]).toMatchObject({ status: "report_ready", statusLabel: "Settled · 1 only in GSTR-2B", atRiskNow: 0, bills: 3, matched: 3 });
    expect(list.summary).toMatchObject({ monthsChecked: 2, range: "Nov to Dec 2026", wonBack: 1530, stillAtRisk: 8334, atRiskMonths: ["November 2026"] });
  });

  it("only looks at LATER months of the SAME client", async () => {
    const { agent, clientId, periodId: november } = await novemberReport();
    // December's 2B uploaded for a different client of the same user doesn't count
    const other = (await agent.post("/api/clients").send({ name: "Bharat Steels", gstin: "29AAGCB7383J1Z4" })).body.client.id;
    expect(other).not.toBe(clientId);
    const fake = db.gstr2bInvoice.rows.find((row) => row.documentNo === "LL/2026/802");
    const otherPeriod = (await agent.post(`/api/clients/${other}/periods`).send({ month: "2026-12" })).body.period.id;
    db.gstr2bInvoice.rows.push({ ...fake, id: "copy-for-other-client", periodId: otherPeriod });
    expect((await results(agent, november)).report.resolvedCount).toBe(0);
  });
});

describe("reports list", () => {
  it("shows months newest first with their status, and an empty list for a new client", async () => {
    const agent = await loggedIn();
    const clientId = (await agent.post("/api/clients").send(ACME)).body.client.id;
    const empty = (await agent.get(`/api/clients/${clientId}/reports`)).body;
    expect(empty).toMatchObject({ client: { name: "Acme Traders" }, summary: { monthsChecked: 0, stillAtRisk: 0 }, months: [] });

    await agent.post(`/api/clients/${clientId}/periods`).send({ month: "2026-10" });
    const listed = (await agent.get(`/api/clients/${clientId}/reports`)).body;
    expect(listed.months).toEqual([expect.objectContaining({ month: "2026-10", status: "not_started", hasResults: false })]);
  });

  it("marks a month stale when its files changed after matching", async () => {
    const { agent, clientId, periodId } = await novemberReport();
    const csvName = "purchase-register-nov-2026.csv";
    await addPurchase(agent, periodId, csvName);
    const row = (await agent.get(`/api/clients/${clientId}/reports`)).body.months[0];
    expect(row).toMatchObject({ status: "stale", statusLabel: "Files changed" });
  });

  it("works the same for a business owner's one business", async () => {
    const { agent, clientId } = await novemberReport({ email: "owner@shop.in", role: "owner" });
    const res = await agent.get(`/api/clients/${clientId}/reports`);
    expect(res.status).toBe(200);
    expect(res.body.months).toHaveLength(1);
  });
});

describe("client view (preview and PDF)", () => {
  it("has the numbers and plain-words supplier list, and no ids or emails", async () => {
    const { agent, periodId } = await novemberReport();
    const res = await agent.get(`/api/periods/${periodId}/client-view`);
    expect(res.status).toBe(200);
    const view = res.body.view;
    expect(view).toMatchObject({
      client: { name: "Acme Traders", gstin: "27AAPFU0939F1ZV" },
      monthLabel: "November 2026",
      sharedBy: "Ravi Kumar",
      expiresAt: null,
      numbers: { safeToClaim: 196155, atRisk: 9864, billsInBooks: 24, matched: 18, needFix: 6, onlyIn2b: 1 },
    });
    expect(view.suppliers[0].lines[0]).toEqual(expect.any(String));
    const text = JSON.stringify(view);
    expect(text).not.toContain("@");
    expect(text).not.toContain(periodId);
  });
});

describe("share links", () => {
  const shareOf = async (agent: Agent, periodId: string) => (await agent.post(`/api/periods/${periodId}/share`)).body as { url: string; expiresAt: string };
  const tokenOf = (url: string) => url.split("/share/")[1];

  it("creates a 30-day link and stores only its hash", async () => {
    const { agent, periodId } = await novemberReport();
    const res = await agent.post(`/api/periods/${periodId}/share`);
    expect(res.status).toBe(201);
    expect(res.body.url).toMatch(/^http:\/\/localhost:3000\/share\/[A-Za-z0-9_-]{43}$/);
    const days = (Date.parse(res.body.expiresAt) - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(29.9);
    expect(days).toBeLessThanOrEqual(30);

    const token = tokenOf(res.body.url);
    const stored = db.shareLink.rows[0];
    expect(stored.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(db.shareLink.rows)).not.toContain(token);

    const status = (await agent.get(`/api/periods/${periodId}/share`)).body.share;
    expect(status).toMatchObject({ active: true, viewCount: 0, expiresAt: res.body.expiresAt });
    expect(status).not.toHaveProperty("url");
  });

  it("needs a finished report", async () => {
    const agent = await loggedIn();
    const clientId = (await agent.post("/api/clients").send(ACME)).body.client.id;
    const periodId = (await agent.post(`/api/clients/${clientId}/periods`).send({ month: "2026-11" })).body.period.id;
    expect((await agent.post(`/api/periods/${periodId}/share`)).status).toBe(409);
  });

  it("opens without a login, shows only that month, and counts views", async () => {
    const { agent, periodId, clientId } = await novemberReport();
    const { url } = await shareOf(agent, periodId);
    const res = await request(app).get(`/api/share/${tokenOf(url)}`);
    expect(res.status).toBe(200);
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.headers["x-robots-tag"]).toBe("noindex, nofollow");
    expect(res.headers["referrer-policy"]).toBe("no-referrer");
    expect(res.body.view).toMatchObject({ client: { name: "Acme Traders" }, monthLabel: "November 2026", sharedBy: "Ravi Kumar" });

    // nothing that identifies records or people beyond what the page shows
    const text = JSON.stringify(res.body);
    for (const secret of [periodId, clientId, db.user.rows[0].id as string, "ravi@example.in", "@"]) expect(text).not.toContain(secret);
    expect(Object.keys(res.body.view).sort()).toEqual(["client", "expiresAt", "matchedAt", "month", "monthLabel", "numbers", "sharedBy", "suppliers"]);
    expect(db.shareLink.rows[0]).toMatchObject({ viewCount: 1, lastViewedAt: expect.any(Date) });
  });

  it("shows the latest results after the month is matched again", async () => {
    const { agent, periodId } = await novemberReport();
    const { url } = await shareOf(agent, periodId);
    await addPurchase(agent, periodId, "purchase-register-nov-2026.csv");
    await agent.post(`/api/periods/${periodId}/match`).send({});
    await processRun(db.matchRun.rows.at(-1)?.id as string);
    const view = (await request(app).get(`/api/share/${tokenOf(url)}`)).body.view;
    expect(view.numbers.billsInBooks).toBe(24);
  });

  it("unknown, revoked, expired and replaced links all give the same 404", async () => {
    const { agent, periodId } = await novemberReport();
    const first = tokenOf((await shareOf(agent, periodId)).url);
    const second = tokenOf((await shareOf(agent, periodId)).url);
    const gone = { error: "This link doesn’t work any more. Ask your accountant for a new one." };

    // a new link stops the old one
    expect((await request(app).get(`/api/share/${first}`)).body).toEqual(gone);
    expect((await request(app).get(`/api/share/${second}`)).status).toBe(200);
    expect(db.shareLink.rows.filter((row) => row.revokedAt === null)).toHaveLength(1);

    // unknown, and not even the right shape
    expect((await request(app).get(`/api/share/${"A".repeat(43)}`)).body).toEqual(gone);
    expect((await request(app).get("/api/share/short")).status).toBe(404);

    // expired
    const active = db.shareLink.rows.find((row) => row.revokedAt === null);
    if (!active) throw new Error("no active link");
    active.expiresAt = new Date(Date.now() - 1000);
    const expired = await request(app).get(`/api/share/${second}`);
    expect(expired.status).toBe(404);
    expect(expired.body).toEqual(gone);
    expect((await agent.get(`/api/periods/${periodId}/share`)).body.share).toEqual({ active: false });

    // revoked
    const third = tokenOf((await shareOf(agent, periodId)).url);
    expect((await agent.delete(`/api/periods/${periodId}/share`)).status).toBe(204);
    expect((await request(app).get(`/api/share/${third}`)).body).toEqual(gone);
  });

  // keep this last: the share limit counts every public read in this file
  it("rate-limits the public link", async () => {
    const { agent, periodId } = await novemberReport();
    const token = tokenOf((await shareOf(agent, periodId)).url);
    let last = 200;
    for (let n = 0; n < 25 && last !== 429; n++) last = (await request(app).get(`/api/share/${token}`)).status;
    expect(last).toBe(429);
  });
});
