import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HttpError } from "../src/lib/httpError.js";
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
const queue = await import("../src/modules/matching/queue.js");
const { processRun, toPaise, safeRunError } = await import("../src/modules/matching/service.js");
const sendMatchJob = vi.mocked(queue.sendMatchJob);

const ACME = { name: "Acme Traders", gstin: "27AAPFU0939F1ZV" };
const NO_SUCH_ID = "00000000-0000-4000-8000-000000000000";
const SAMPLE_MAPPING = { supplierGstin: 2, supplierName: 1, invoiceNo: 3, invoiceDate: 4, taxableValue: 5, igst: 6, cgst: 7, sgst: 8, cess: 9, total: 10 };

type Agent = ReturnType<typeof request.agent>;

const loggedIn = async (email = "ravi@example.in") => {
  const agent = request.agent(app);
  await agent.post("/api/auth/signup").send({ role: "accountant", email, password: "correct-horse-battery" });
  return agent;
};

const withPeriod = async (email?: string) => {
  const agent = await loggedIn(email);
  const created = await agent.post("/api/clients").send(ACME);
  const opened = await agent.post(`/api/clients/${created.body.client.id}/periods`).send({ month: "2026-11" });
  return { agent, clientId: created.body.client.id as string, periodId: opened.body.period.id as string };
};

const upload2b = (agent: Agent, periodId: string) =>
  agent.post(`/api/periods/${periodId}/gstr2b`).attach("file", sample("gstr2b-nov-2026.json"), "gstr2b-nov-2026.json");

const addPurchase = async (agent: Agent, periodId: string, name = "purchase-register-nov-2026.xlsx") => {
  const staged = (await agent.post(`/api/periods/${periodId}/purchase-files`).attach("file", sample(name), name)).body;
  await agent.post(`/api/purchase-files/${staged.file.id}/mapping`).send({ mapping: staged.mapping ?? SAMPLE_MAPPING });
  return staged.file.id as string;
};

// the sample month with both files saved: status "ready"
const readyPeriod = async (email?: string) => {
  const setup = await withPeriod(email);
  await upload2b(setup.agent, setup.periodId);
  const purchaseFileId = await addPurchase(setup.agent, setup.periodId);
  return { ...setup, purchaseFileId };
};

const start = (agent: Agent, periodId: string) => agent.post(`/api/periods/${periodId}/match`).send({});
const status = (agent: Agent, periodId: string) => agent.get(`/api/periods/${periodId}/match`);
const lastRunId = () => (db.matchRun.rows.at(-1)?.id as string) ?? "";

beforeEach(() => {
  db.reset();
  sendMatchJob.mockReset().mockResolvedValue("job-1");
});
afterEach(() => {
  delete process.env.MATCH_FORCE_FAIL;
});

describe("logged out", () => {
  it.each([
    ["post", `/api/periods/${NO_SUCH_ID}/match`],
    ["get", `/api/periods/${NO_SUCH_ID}/match`],
    ["get", `/api/periods/${NO_SUCH_ID}/results`],
  ] as const)("%s %s answers 401", async (method, path) => {
    const res = await request(app)[method](path).send({});
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: "Please log in to continue." });
  });
});

describe("ownership", () => {
  it("another user's month answers 404 everywhere, like one that doesn't exist", async () => {
    const { periodId, agent: owner } = await readyPeriod("owner@example.in");
    await start(owner, periodId);
    await processRun(lastRunId());
    const other = await loggedIn("other@example.in");

    for (const res of [await start(other, periodId), await status(other, periodId), await other.get(`/api/periods/${periodId}/results`)]) {
      expect(res.status).toBe(404);
      expect(res.body).toEqual({ error: "This month wasn't found." });
    }
    for (const id of [NO_SUCH_ID, "not-a-uuid"]) {
      expect((await start(other, id)).status).toBe(404);
      expect((await status(other, id)).status).toBe(404);
    }
    // nothing was started for the other user
    expect(sendMatchJob).toHaveBeenCalledTimes(1);
  });
});

describe("start matching", () => {
  it("409 when the month isn't ready", async () => {
    const { agent, periodId } = await withPeriod();
    await upload2b(agent, periodId);
    const res = await start(agent, periodId);
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: "Upload a GSTR-2B and save at least one purchase file before matching." });
    expect(db.matchRun.rows).toHaveLength(0);
    expect(sendMatchJob).not.toHaveBeenCalled();
  });

  it("202: queues one job and marks the month as matching", async () => {
    const { agent, periodId, clientId } = await readyPeriod();
    const res = await start(agent, periodId);

    expect(res.status).toBe(202);
    expect(res.body.match.run).toMatchObject({ status: "queued", step: "queued", stale: false, error: null });
    expect(res.body.match.period.status).toBe("matching");
    expect(sendMatchJob).toHaveBeenCalledWith(periodId, res.body.match.run.id);
    const clients = (await agent.get("/api/clients")).body.clients;
    expect(clients.find((c: { id: string }) => c.id === clientId).status).toBe("Matching");
  });

  it("starting again while it runs hands back the same run", async () => {
    const { agent, periodId } = await readyPeriod();
    const first = await start(agent, periodId);
    const second = await start(agent, periodId);
    expect(second.status).toBe(202);
    expect(second.body.match.run.id).toBe(first.body.match.run.id);
    expect(db.matchRun.rows).toHaveLength(1);
    expect(sendMatchJob).toHaveBeenCalledTimes(1);
  });

  it("files can't change while matching runs", async () => {
    const { agent, periodId } = await readyPeriod();
    await start(agent, periodId);
    const res = await upload2b(agent, periodId);
    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/Matching is running/);
  });

  it("if the queue can't take the job, nothing is left half-started", async () => {
    const { agent, periodId } = await readyPeriod();
    sendMatchJob.mockRejectedValueOnce(new HttpError(503, "Matching can't start right now. Please try again in a minute."));
    const res = await start(agent, periodId);
    expect(res.status).toBe(503);
    expect(res.body).toEqual({ error: "Matching can't start right now. Please try again in a minute." });
    expect(db.matchRun.rows).toHaveLength(0);
    expect((await agent.get(`/api/periods/${periodId}`)).body.period.status).toBe("ready");
  });
});

describe("the worker", () => {
  it("matches the sample month: buckets, totals, steps and status", async () => {
    const { agent, periodId, clientId } = await readyPeriod();
    await start(agent, periodId);
    await processRun(lastRunId());

    const res = await status(agent, periodId);
    expect(res.status).toBe(200);
    const match = res.body.match;
    expect(match.period.status).toBe("done");
    expect(match.run).toMatchObject({ status: "done", step: "done", attempts: 1, error: null });
    expect(match.totals).toMatchObject({
      counts: { matched: 18, mismatch: 1, missing_in_2b: 5, only_in_2b: 1 },
      billsCompared: 24,
      invoicesCompared: 20,
      safeToClaim: 196155,
      atRisk: 9864,
      itcNotAvailable: 1350,
      suppliersToContact: 5,
      notUsed: { b2ba: 1, cdnr: 1 },
    });
    expect(match.steps.map((s: { key: string; state: string }) => `${s.key}:${s.state}`)).toEqual([
      "reading:done", "ai:skipped", "checking:done", "matching:done", "writing:done", "done:done",
    ]);
    expect(match.activity[0].message).toBe("Report ready");
    expect(match.hasResults).toBe(true);
    expect(db.matchResult.rows).toHaveLength(25);

    const summary = (await agent.get(`/api/periods/${periodId}`)).body.period;
    expect(summary).toMatchObject({ status: "done", ready: true, match: { status: "done", stale: false, hasResults: true } });
    const client = (await agent.get(`/api/clients/${clientId}`)).body.client;
    expect(client.status).toBe("Report ready");
  });

  it("a finished run is left alone if the job runs twice", async () => {
    const { agent, periodId } = await readyPeriod();
    await start(agent, periodId);
    await processRun(lastRunId());
    await processRun(lastRunId());
    expect(db.matchResult.rows).toHaveLength(25);
    expect(db.matchRun.rows[0].attempts).toBe(1);
  });

  it("retries once after a crash, then fails with a safe message", async () => {
    const { agent, periodId, clientId } = await readyPeriod();
    await start(agent, periodId);
    process.env.MATCH_FORCE_FAIL = "1";
    const runId = lastRunId();
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});

    // first try: throws so pg-boss runs it again
    await expect(processRun(runId, { retryCount: 0, retryLimit: 1 })).rejects.toThrow("Forced failure");
    expect((await status(agent, periodId)).body.match.run).toMatchObject({ status: "queued", attempts: 1 });

    // second try: marked failed, nothing thrown
    await processRun(runId, { retryCount: 1, retryLimit: 1 });
    errors.mockRestore();
    const match = (await status(agent, periodId)).body.match;
    expect(match.period.status).toBe("failed");
    expect(match.run).toMatchObject({ status: "failed", attempts: 2, error: "This was a test failure (MATCH_FORCE_FAIL is on). Turn it off and try again." });
    expect(JSON.stringify(match)).not.toMatch(/Forced failure|at processRun|\.ts:/);
    expect(match.steps.find((s: { state: string }) => s.state === "failed")?.key).toBe("checking");
    expect((await agent.get(`/api/clients/${clientId}`)).body.client.status).toBe("Failed");

    // try again now: starts from failed
    delete process.env.MATCH_FORCE_FAIL;
    const again = await start(agent, periodId);
    expect(again.status).toBe(202);
    await processRun(lastRunId());
    expect((await status(agent, periodId)).body.match.run.status).toBe("done");
    // the failed run is gone; only the latest run is kept
    expect(db.matchRun.rows).toHaveLength(1);
  });

  it("safe error text never includes internal details", () => {
    expect(safeRunError(new Error("relation \"x\" does not exist at /src/a.ts:1"))).toBe(
      "Something went wrong while matching these files. Please try again. If it keeps failing, upload the files again.",
    );
    expect(safeRunError(Object.assign(new Error("connect ETIMEDOUT"), { code: "ETIMEDOUT" }))).toMatch(/lost the connection/);
  });

  it("a run stuck far too long is marked failed when the status is read", async () => {
    const { agent, periodId } = await readyPeriod();
    await start(agent, periodId);
    db.matchRun.rows[0].createdAt = new Date(Date.now() - 60 * 60_000);
    const match = (await status(agent, periodId)).body.match;
    expect(match.run).toMatchObject({ status: "failed", error: "Matching took too long and was stopped. Please try again." });
    expect(match.period.status).toBe("failed");
  });

  it("reads money from Decimal text without floats", () => {
    expect(toPaise("1234.56")).toBe(123456);
    expect(toPaise("0.1")).toBe(10);
    expect(toPaise("-5.07")).toBe(-507);
    expect(toPaise(null)).toBe(0);
  });
});

describe("results", () => {
  it("409 before matching has finished", async () => {
    const { agent, periodId } = await readyPeriod();
    await start(agent, periodId);
    const res = await agent.get(`/api/periods/${periodId}/results`);
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: "Matching hasn’t finished for this month yet." });
  });

  it("pages, filters by bucket and searches", async () => {
    const { agent, periodId } = await readyPeriod();
    await start(agent, periodId);
    await processRun(lastRunId());

    const all = await agent.get(`/api/periods/${periodId}/results`);
    expect(all.status).toBe(200);
    expect(all.body).toMatchObject({ page: 1, pageSize: 50, total: 25, pages: 1, stale: false });
    expect(all.body.results).toHaveLength(25);
    expect(all.body.results[0]).toMatchObject({ bucket: expect.any(String), reasonText: expect.any(String) });

    const mismatch = (await agent.get(`/api/periods/${periodId}/results?bucket=mismatch`)).body;
    expect(mismatch.total).toBe(1);
    expect(mismatch.results[0]).toMatchObject({ invoiceNo: "THS-2026-131", rule: "tax_mismatch", bookTax: 5040, portalTax: 7560, amountAtRisk: 0 });
    expect(mismatch.results[0].supplierMessage).toContain("Acme Traders");

    const search = (await agent.get(`/api/periods/${periodId}/results?q=ths-2026-131`)).body;
    expect(search.results.map((r: { invoiceNo: string }) => r.invoiceNo)).toEqual(["THS-2026-131"]);

    const missing = (await agent.get(`/api/periods/${periodId}/results?bucket=missing_in_2b`)).body;
    expect(missing.total).toBe(5);
    expect(missing.results.every((r: { supplierMessage: string | null }) => r.supplierMessage)).toBe(true);

    const pastEnd = (await agent.get(`/api/periods/${periodId}/results?page=2`)).body;
    expect(pastEnd).toMatchObject({ page: 2, total: 25, results: [] });

    expect((await agent.get(`/api/periods/${periodId}/results?bucket=nope`)).status).toBe(400);
    expect((await agent.get(`/api/periods/${periodId}/results?page=0`)).status).toBe(400);
  });

  it("pages of 50 when there are more rows", async () => {
    const { agent, periodId } = await readyPeriod();
    await start(agent, periodId);
    await processRun(lastRunId());
    const runId = db.matchRun.rows[0].id;
    for (let n = 0; n < 60; n++) {
      db.matchResult.rows.push({ ...db.matchResult.rows[0], id: `extra-${n}`, runId, sortOrder: 100 + n });
    }
    const second = (await agent.get(`/api/periods/${periodId}/results?page=2`)).body;
    expect(second).toMatchObject({ total: 85, pages: 2 });
    expect(second.results).toHaveLength(35);
  });
});

describe("stale results", () => {
  it("changing the files after a run marks it stale; running again clears it", async () => {
    const { agent, periodId } = await readyPeriod();
    await start(agent, periodId);
    await processRun(lastRunId());

    // the same register again, as CSV: the books change
    await addPurchase(agent, periodId, "purchase-register-nov-2026.csv");
    const summary = (await agent.get(`/api/periods/${periodId}`)).body.period;
    expect(summary).toMatchObject({ status: "ready", ready: true, match: { status: "done", stale: true, hasResults: true } });
    const results = (await agent.get(`/api/periods/${periodId}/results`)).body;
    expect(results.stale).toBe(true);

    await start(agent, periodId);
    await processRun(lastRunId());
    const fresh = (await agent.get(`/api/periods/${periodId}/results`)).body;
    expect(fresh.stale).toBe(false);
    // 24 bills uploaded twice: every repeat is a duplicate, counted once (the
    // bill with no invoice number too, since the copies are in different files)
    expect(fresh.totals.counts).toEqual({ matched: 18, mismatch: 1, missing_in_2b: 5, only_in_2b: 1 });
    expect(fresh.totals).toMatchObject({ duplicates: 24, safeToClaim: 196155, atRisk: 9864 });
    expect(db.matchRun.rows).toHaveLength(1);
  });

  it("removing a file sends the month back to draft and keeps the old results, stale", async () => {
    const { agent, periodId, purchaseFileId } = await readyPeriod();
    await start(agent, periodId);
    await processRun(lastRunId());
    await agent.delete(`/api/source-files/${purchaseFileId}`);
    const summary = (await agent.get(`/api/periods/${periodId}`)).body.period;
    expect(summary).toMatchObject({ status: "draft", ready: false, match: { stale: true, hasResults: true } });
    expect((await start(agent, periodId)).status).toBe(409);
  });
});
