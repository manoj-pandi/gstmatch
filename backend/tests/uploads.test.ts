import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FakeDb } from "./helpers/fakeDb.js";
import { csv, PDF, sample } from "./helpers/files.js";

vi.mock("../src/db.js", async () => {
  const { createFakeDb } = await import("./helpers/fakeDb.js");
  return { db: createFakeDb(), isDbUp: vi.fn().mockResolvedValue(true) };
});
vi.mock("../src/lib/email.js", () => ({ sendEmail: vi.fn().mockResolvedValue(undefined) }));

const { app } = await import("../src/app.js");
const { db } = (await import("../src/db.js")) as unknown as { db: FakeDb };
const { PHOTO_MESSAGE } = await import("../src/modules/uploads/parsers/readFile.js");

// the sample files are for this GSTIN (see samples/README.md)
const ACME = { name: "Acme Traders", gstin: "27AAPFU0939F1ZV" };
const BHARAT = { name: "Bharat Steels", gstin: "29AAGCB7383J1Z4" };
const NO_SUCH_ID = "00000000-0000-4000-8000-000000000000";
const SAMPLE_MAPPING = { supplierGstin: 2, supplierName: 1, invoiceNo: 3, invoiceDate: 4, taxableValue: 5, igst: 6, cgst: 7, sgst: 8, cess: 9, total: 10 };

type Agent = ReturnType<typeof request.agent>;

const loggedIn = async (email = "ravi@example.in") => {
  const agent = request.agent(app);
  await agent.post("/api/auth/signup").send({ role: "accountant", email, password: "correct-horse-battery" });
  return agent;
};

// a logged-in accountant with the sample client and a November 2026 period
const withPeriod = async (email?: string, client = ACME) => {
  const agent = await loggedIn(email);
  const created = await agent.post("/api/clients").send(client);
  const opened = await agent.post(`/api/clients/${created.body.client.id}/periods`).send({ month: "2026-11" });
  return { agent, clientId: created.body.client.id as string, periodId: opened.body.period.id as string };
};

const upload2b = (agent: Agent, periodId: string, name = "gstr2b-nov-2026.json") =>
  agent.post(`/api/periods/${periodId}/gstr2b`).attach("file", sample(name), name);
const uploadPurchase = (agent: Agent, periodId: string, file: Buffer = sample("purchase-register-nov-2026.xlsx"), name = "Purchase_Register_Nov.xlsx") =>
  agent.post(`/api/periods/${periodId}/purchase-files`).attach("file", file, name);

beforeEach(() => db.reset());

describe("logged out", () => {
  it.each([
    ["get", `/api/clients/${NO_SUCH_ID}/periods`],
    ["post", `/api/clients/${NO_SUCH_ID}/periods`],
    ["get", `/api/periods/${NO_SUCH_ID}`],
    ["post", `/api/periods/${NO_SUCH_ID}/gstr2b`],
    ["post", `/api/periods/${NO_SUCH_ID}/purchase-files`],
    ["get", `/api/purchase-files/${NO_SUCH_ID}`],
    ["post", `/api/purchase-files/${NO_SUCH_ID}/mapping`],
    ["delete", `/api/source-files/${NO_SUCH_ID}`],
  ] as const)("%s %s answers 401", async (method, path) => {
    const res = await request(app)[method](path).send({});
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: "Please log in to continue." });
  });

  it("doesn't read an uploaded file before checking the login", async () => {
    const res = await request(app).post(`/api/periods/${NO_SUCH_ID}/gstr2b`).attach("file", sample("gstr2b-nov-2026.json"), "x.json");
    expect(res.status).toBe(401);
  });
});

describe("periods", () => {
  it("creates a month once, then opens the same one", async () => {
    const agent = await loggedIn();
    const client = (await agent.post("/api/clients").send(ACME)).body.client;
    const first = await agent.post(`/api/clients/${client.id}/periods`).send({ month: "2026-11" });
    const again = await agent.post(`/api/clients/${client.id}/periods`).send({ month: "2026-11" });

    expect(first.status).toBe(201);
    expect(again.status).toBe(200);
    expect(again.body.period.id).toBe(first.body.period.id);
    expect(first.body.period).toEqual({
      id: expect.any(String),
      month: "2026-11",
      monthLabel: "November 2026",
      status: "draft",
      client: { id: client.id, name: "Acme Traders", gstin: ACME.gstin },
      gstr2b: null,
      purchases: { files: [], rows: 0, warnings: 0 },
      bills: { files: [], pending: 0, ai: { enabled: false, acknowledged: false, maxBills: 30 } },
      ready: false,
      match: null,
    });
    expect(db.period.rows).toHaveLength(1);
  });

  it("lists a client's months, newest first", async () => {
    const agent = await loggedIn();
    const client = (await agent.post("/api/clients").send(ACME)).body.client;
    await agent.post(`/api/clients/${client.id}/periods`).send({ month: "2026-09" });
    await agent.post(`/api/clients/${client.id}/periods`).send({ month: "2026-11" });
    const res = await agent.get(`/api/clients/${client.id}/periods`);
    expect(res.body.periods.map((p: { monthLabel: string }) => p.monthLabel)).toEqual(["November 2026", "September 2026"]);
  });

  it.each([
    [{ month: "2026-13" }, "Pick a month"],
    [{ month: "Nov 2026" }, "Pick a month"],
    [{}, "Pick a month"],
    [{ month: "2017-06" }, "GST returns start from July 2017."],
    [{ month: "2099-01" }, "You can't pick a month that hasn't started yet."],
  ])("answers 400 for %j", async (body, error) => {
    const agent = await loggedIn();
    const client = (await agent.post("/api/clients").send(ACME)).body.client;
    const res = await agent.post(`/api/clients/${client.id}/periods`).send(body);
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error });
  });
});

describe("GSTR-2B upload", () => {
  it.each(["gstr2b-nov-2026.json", "gstr2b-nov-2026.xlsx"])("reads %s and sums it up", async (name) => {
    const { agent, periodId } = await withPeriod();
    const res = await upload2b(agent, periodId, name);

    expect(res.status).toBe(200);
    expect(res.body.period.gstr2b).toEqual({
      file: { id: expect.any(String), kind: "gstr2b", status: "saved", name, size: expect.any(Number), rowCount: 22, warningCount: 0, uploadedAt: expect.any(String) },
      invoices: 22,
      suppliers: 13,
      totalItc: 210_321,
      sections: { b2b: 20, b2ba: 1, cdnr: 1 },
      notUsed: { isd: 1 },
      skipped: [],
    });
    expect(db.gstr2bInvoice.rows).toHaveLength(22);
    // money as exact decimal strings, dates as dates, numbers untouched
    expect(db.gstr2bInvoice.rows.find((row) => row.documentNo === "INV/2026/0412")).toMatchObject({
      taxableValue: "125000.00",
      cgst: "11250.00",
      documentDate: new Date("2026-11-05T00:00:00.000Z"),
    });
  });

  it("replaces the earlier GSTR-2B instead of adding to it", async () => {
    const { agent, periodId } = await withPeriod();
    await upload2b(agent, periodId, "gstr2b-nov-2026.json");
    const res = await upload2b(agent, periodId, "gstr2b-nov-2026.xlsx");

    expect(res.body.period.gstr2b.file.name).toBe("gstr2b-nov-2026.xlsx");
    expect(db.sourceFile.rows.filter((file) => file.kind === "gstr2b")).toHaveLength(1);
    expect(db.gstr2bInvoice.rows).toHaveLength(22);
  });

  it("refuses another client's GSTR-2B and keeps nothing", async () => {
    const { agent, periodId } = await withPeriod(undefined, BHARAT);
    const res = await upload2b(agent, periodId);
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("This GSTR-2B is for GSTIN 27AAPFU0939F1ZV, but this client's GSTIN is 29AAGCB7383J1Z4. Check you picked the right client.");
    expect(res.body.details).toEqual({ code: "gstr2b_wrong_gstin", fileGstin: "27AAPFU0939F1ZV", clientGstin: "29AAGCB7383J1Z4", fileMonth: "2026-11" });
    expect(db.sourceFile.rows).toHaveLength(0);
  });

  it("names the right client when the GSTR-2B is for another of the user's own clients", async () => {
    const { agent, periodId } = await withPeriod(undefined, BHARAT);
    const acme = (await agent.post("/api/clients").send(ACME)).body.client;
    const res = await upload2b(agent, periodId);
    expect(res.status).toBe(400);
    expect(res.body.details.otherClient).toEqual({ id: acme.id, name: "Acme Traders" });
  });

  it("never names a client that belongs to someone else", async () => {
    // Meera has a client with the file's GSTIN; Ravi doesn't
    const meera = await loggedIn("meera@example.in");
    await meera.post("/api/clients").send(ACME);
    const { agent, periodId } = await withPeriod("ravi@example.in", BHARAT);
    const res = await upload2b(agent, periodId);
    expect(res.status).toBe(400);
    expect(res.body.details).not.toHaveProperty("otherClient");
    expect(JSON.stringify(res.body)).not.toContain("Acme Traders");
  });

  it("refuses another month's GSTR-2B", async () => {
    const agent = await loggedIn();
    const client = (await agent.post("/api/clients").send(ACME)).body.client;
    const october = (await agent.post(`/api/clients/${client.id}/periods`).send({ month: "2026-10" })).body.period;
    const res = await upload2b(agent, october.id);
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("This GSTR-2B is for November 2026, but this page is October 2026.");
    expect(res.body.details).toEqual({ code: "gstr2b_wrong_month", fileMonth: "2026-11", periodMonth: "2026-10" });
  });

  it.each([
    [PDF, "bill.pdf", 415, "Upload the GSTR-2B as JSON or Excel, exactly as downloaded from the GST portal."],
    [Buffer.from("not json, just words"), "2b.json", 415, "Upload the GSTR-2B as JSON or Excel, exactly as downloaded from the GST portal."],
    [Buffer.from('{"data": {'), "2b.json", 400, "This JSON file is damaged or incomplete. Download it from the portal again."],
  ])("refuses a bad file (%#)", async (file, name, status, error) => {
    const { agent, periodId } = await withPeriod();
    const res = await agent.post(`/api/periods/${periodId}/gstr2b`).attach("file", file, name);
    expect(res.status).toBe(status);
    expect(res.body).toEqual({ error });
  });

  it("asks for a file when none is sent", async () => {
    const { agent, periodId } = await withPeriod();
    const res = await agent.post(`/api/periods/${periodId}/gstr2b`).field("note", "no file");
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "Choose a file to upload." });
  });

  it("refuses files over 10 MB with 413", async () => {
    const { agent, periodId } = await withPeriod();
    const res = await agent.post(`/api/periods/${periodId}/gstr2b`).attach("file", Buffer.alloc(10 * 1024 * 1024 + 1, 32), "big.json");
    expect(res.status).toBe(413);
    expect(res.body.error).toMatch(/over 10 MB/);
  });

  it("refuses two files in one request", async () => {
    const { agent, periodId } = await withPeriod();
    const res = await agent
      .post(`/api/periods/${periodId}/gstr2b`)
      .attach("file", sample("gstr2b-nov-2026.json"), "a.json")
      .attach("file", sample("gstr2b-nov-2026.json"), "b.json");
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "Upload one file at a time." });
  });
});

describe("purchase files", () => {
  it("stages the file, suggests columns and shows the first 10 rows", async () => {
    const { agent, periodId } = await withPeriod();
    const res = await uploadPurchase(agent, periodId);

    expect(res.status).toBe(201);
    expect(res.body.file).toMatchObject({ kind: "purchase", status: "staged", name: "Purchase_Register_Nov.xlsx", rowCount: 24 });
    expect(res.body.headerRow).toBe(4);
    expect(res.body.mapping).toEqual(SAMPLE_MAPPING);
    expect(res.body.mappingSource).toBe("guessed");
    expect(res.body.preview).toHaveLength(10);
    expect(res.body.fields.filter((f: { required: boolean }) => f.required).map((f: { key: string }) => f.key)).toEqual([
      "supplierGstin", "invoiceNo", "invoiceDate", "taxableValue",
    ]);
    // the cells wait in staging; the file itself is gone
    expect(db.purchaseStaging.rows).toHaveLength(1);
    expect(db.purchaseStaging.rows[0].ownerId).toBe(db.user.rows[0].id);
    expect(db.purchaseBill.rows).toHaveLength(0);
  });

  it("saves the rows with the confirmed columns and lists the problems", async () => {
    const { agent, periodId } = await withPeriod();
    const staged = (await uploadPurchase(agent, periodId)).body;
    const res = await agent.post(`/api/purchase-files/${staged.file.id}/mapping`).send({ mapping: SAMPLE_MAPPING });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ saved: 24, skipped: 0, rowsWithProblems: 3, problemCount: 3 });
    expect(res.body.problems).toEqual([
      { row: 19, field: "invoiceDate", message: "Dated 28/10/2026, which is outside November 2026." },
      { row: 28, field: "supplierGstin", message: expect.stringContaining("The last character doesn't match") },
      { row: 29, field: "invoiceNo", message: "No invoice number." },
    ]);
    expect(res.body.file).toMatchObject({ status: "saved", rowCount: 24, warningCount: 3 });
    expect(res.body.summary.purchases).toMatchObject({ rows: 24, warnings: 3 });
    expect(db.purchaseBill.rows).toHaveLength(24);
    expect(db.purchaseStaging.rows).toHaveLength(0);
    expect(db.purchaseBill.rows[2]).toMatchObject({ invoiceNo: "INV-2026-0412", taxableValue: "125000.00", total: "147500.00" });
  });

  it("reads the CSV too", async () => {
    const { agent, periodId } = await withPeriod();
    const staged = (await uploadPurchase(agent, periodId, sample("purchase-register-nov-2026.csv"), "register.csv")).body;
    const res = await agent.post(`/api/purchase-files/${staged.file.id}/mapping`).send({ mapping: staged.mapping });
    expect(res.body).toMatchObject({ saved: 24, rowsWithProblems: 3 });
  });

  it("suggests last month's columns next time", async () => {
    const { agent, periodId, clientId } = await withPeriod();
    const custom = csv([["Ref No", "Vendor", "Tax ID", "Doc Dt", "Base Amt", "GST No"], ["A-1", "X", "27ZZAFZ1001K1ZB", "01/11/2026", "100", "n/a"]]);
    const first = (await uploadPurchase(agent, periodId, custom, "a.csv")).body;
    // the user corrects the guess: GSTIN is "Tax ID", not "GST No"
    const mapping = { supplierGstin: 2, supplierName: 1, invoiceNo: 0, invoiceDate: 3, taxableValue: 4 };
    await agent.post(`/api/purchase-files/${first.file.id}/mapping`).send({ mapping });

    const december = (await agent.post(`/api/clients/${clientId}/periods`).send({ month: "2026-12" })).body.period;
    const next = (await uploadPurchase(agent, december.id, custom, "b.csv")).body;
    expect(next.mappingSource).toBe("saved");
    expect(next.mapping).toMatchObject(mapping);
  });

  it("recognises a header row by last month's column names alone", async () => {
    const { agent, periodId, clientId } = await withPeriod();
    db.client.rows[0].purchaseMapping = { invoiceNo: "Ref", supplierGstin: "Tax ID", invoiceDate: "Doc Dt", taxableValue: "Base" };
    const odd = csv([["Ledger export"], ["Ref", "Tax ID", "Doc Dt", "Base"], ["A-1", "27ZZAFZ1001K1ZB", "01/11/2026", "100"]]);
    const res = await uploadPurchase(agent, periodId, odd, "odd.csv");
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ headerRow: 2, mappingSource: "saved", mapping: { invoiceNo: 0, supplierGstin: 1, invoiceDate: 2, taxableValue: 3 } });
    expect(clientId).toBeTruthy();
  });

  it("opens a staged file again, e.g. after a reload", async () => {
    const { agent, periodId } = await withPeriod();
    const staged = (await uploadPurchase(agent, periodId)).body;
    const res = await agent.get(`/api/purchase-files/${staged.file.id}`);
    expect(res.status).toBe(200);
    expect(res.body.headers).toEqual(staged.headers);

    await agent.post(`/api/purchase-files/${staged.file.id}/mapping`).send({ mapping: SAMPLE_MAPPING });
    const after = await agent.get(`/api/purchase-files/${staged.file.id}`);
    expect(after.status).toBe(409);
    const again = await agent.post(`/api/purchase-files/${staged.file.id}/mapping`).send({ mapping: SAMPLE_MAPPING });
    expect(again.status).toBe(409);
    expect(db.purchaseBill.rows).toHaveLength(24);
  });

  it("answers 400 for a mapping without a required column", async () => {
    const { agent, periodId } = await withPeriod();
    const staged = (await uploadPurchase(agent, periodId)).body;
    const res = await agent.post(`/api/purchase-files/${staged.file.id}/mapping`).send({ mapping: { ...SAMPLE_MAPPING, invoiceDate: null } });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "Pick the column for Invoice date." });
  });

  it("forgets a staged file after 24 hours", async () => {
    const { agent, periodId } = await withPeriod();
    const staged = (await uploadPurchase(agent, periodId)).body;
    db.purchaseStaging.rows[0].expiresAt = new Date(Date.now() - 1000);
    const res = await agent.post(`/api/purchase-files/${staged.file.id}/mapping`).send({ mapping: SAMPLE_MAPPING });
    expect(res.status).toBe(410);
    expect(res.body).toEqual({ error: "This upload has expired. Upload the file again." });
    expect(db.sourceFile.rows).toHaveLength(0);
  });

  it("drops day-old staged files when the next file arrives", async () => {
    const { agent, periodId } = await withPeriod();
    await uploadPurchase(agent, periodId);
    db.sourceFile.rows[0].uploadedAt = new Date(Date.now() - 25 * 3_600_000);
    await uploadPurchase(agent, periodId);
    expect(db.sourceFile.rows).toHaveLength(1);
    expect(db.purchaseStaging.rows).toHaveLength(1);
  });

  it("refuses PDFs and photos with the later-update message", async () => {
    const { agent, periodId } = await withPeriod();
    const res = await uploadPurchase(agent, periodId, PDF, "ABC_Paints_Nov.pdf");
    expect(res.status).toBe(415);
    expect(res.body).toEqual({ error: PHOTO_MESSAGE });
  });

  it("allows 10 purchase files a month", async () => {
    const { agent, periodId } = await withPeriod();
    const file = sample("purchase-register-nov-2026.csv");
    for (let i = 0; i < 10; i++) expect((await uploadPurchase(agent, periodId, file, `r${i}.csv`)).status).toBe(201);
    const res = await uploadPurchase(agent, periodId, file, "r10.csv");
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: "This month already has 10 purchase files. Remove one to add another." });
  });

  it("keeps only a plain file name", async () => {
    const { agent, periodId } = await withPeriod();
    const res = await uploadPurchase(agent, periodId, sample("purchase-register-nov-2026.csv"), "C:\\Users\\me\\Desktop\\reg.csv");
    expect(res.body.file.name).toBe("reg.csv");
  });
});

describe("ready to match", () => {
  it("is ready with a GSTR-2B and a saved purchase file, and draft again when one goes", async () => {
    const { agent, periodId } = await withPeriod();
    await upload2b(agent, periodId);
    expect((await agent.get(`/api/periods/${periodId}`)).body.period.status).toBe("draft");

    const staged = (await uploadPurchase(agent, periodId)).body;
    // a staged file doesn't count until its rows are saved
    expect((await agent.get(`/api/periods/${periodId}`)).body.period.ready).toBe(false);
    const saved = await agent.post(`/api/purchase-files/${staged.file.id}/mapping`).send({ mapping: SAMPLE_MAPPING });
    expect(saved.body.summary).toMatchObject({ status: "ready", ready: true });

    const removed = await agent.delete(`/api/source-files/${staged.file.id}`);
    expect(removed.status).toBe(200);
    expect(removed.body.period).toMatchObject({ status: "draft", ready: false, purchases: { files: [], rows: 0 } });
    expect(db.purchaseBill.rows).toHaveLength(0);
  });

  it("removing the GSTR-2B removes its invoices", async () => {
    const { agent, periodId } = await withPeriod();
    const res = await upload2b(agent, periodId);
    await agent.delete(`/api/source-files/${res.body.period.gstr2b.file.id}`);
    expect(db.gstr2bInvoice.rows).toHaveLength(0);
    expect((await agent.get(`/api/periods/${periodId}`)).body.period.gstr2b).toBeNull();
  });

  it("deleting a client removes its months, files and rows", async () => {
    const { agent, periodId, clientId } = await withPeriod();
    await upload2b(agent, periodId);
    await uploadPurchase(agent, periodId);
    await db.client.deleteMany({ where: { id: clientId } });
    expect([db.period, db.sourceFile, db.gstr2bInvoice, db.purchaseStaging].map((table) => table.rows.length)).toEqual([0, 0, 0, 0]);
  });
});

describe("another user's data answers 404", () => {
  it("everywhere, and changes nothing", async () => {
    const ravi = await withPeriod("ravi@example.in");
    await upload2b(ravi.agent, ravi.periodId);
    const staged = (await uploadPurchase(ravi.agent, ravi.periodId)).body;
    const gstr2bFileId = db.sourceFile.rows.find((file) => file.kind === "gstr2b")?.id as string;

    const meera = await loggedIn("meera@example.in");
    const checks = [
      await meera.get(`/api/clients/${ravi.clientId}/periods`),
      await meera.post(`/api/clients/${ravi.clientId}/periods`).send({ month: "2026-10" }),
      await meera.get(`/api/periods/${ravi.periodId}`),
      await meera.post(`/api/periods/${ravi.periodId}/gstr2b`).attach("file", sample("gstr2b-nov-2026.json"), "x.json"),
      await meera.post(`/api/periods/${ravi.periodId}/purchase-files`).attach("file", sample("purchase-register-nov-2026.csv"), "x.csv"),
      await meera.get(`/api/purchase-files/${staged.file.id}`),
      await meera.post(`/api/purchase-files/${staged.file.id}/mapping`).send({ mapping: SAMPLE_MAPPING }),
      await meera.delete(`/api/source-files/${gstr2bFileId}`),
      await meera.delete(`/api/source-files/${staged.file.id}`),
    ];
    expect(checks.map((res) => res.status)).toEqual([404, 404, 404, 404, 404, 404, 404, 404, 404]);
    expect(checks.map((res) => res.body.error)).toEqual([
      "Client not found.", "Client not found.", "This month wasn't found.", "This month wasn't found.", "This month wasn't found.",
      "File not found.", "File not found.", "File not found.", "File not found.",
    ]);
    // Ravi's data is untouched
    expect(db.period.rows).toHaveLength(1);
    expect(db.sourceFile.rows).toHaveLength(2);
    expect(db.gstr2bInvoice.rows).toHaveLength(22);
    expect(db.purchaseStaging.rows).toHaveLength(1);
  });

  it.each([
    ["get", "/api/periods/not-a-uuid"],
    ["get", "/api/purchase-files/not-a-uuid"],
    ["delete", "/api/source-files/not-a-uuid"],
    ["get", `/api/periods/${NO_SUCH_ID}`],
  ] as const)("%s %s answers 404", async (method, path) => {
    const agent = await loggedIn();
    expect((await agent[method](path)).status).toBe(404);
  });
});
