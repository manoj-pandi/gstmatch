import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FakeDb } from "./helpers/fakeDb.js";

vi.mock("../src/db.js", async () => {
  const { createFakeDb } = await import("./helpers/fakeDb.js");
  return { db: createFakeDb(), isDbUp: vi.fn().mockResolvedValue(true) };
});
vi.mock("../src/lib/email.js", () => ({ sendEmail: vi.fn().mockResolvedValue(undefined) }));

const { app } = await import("../src/app.js");
const { db } = (await import("../src/db.js")) as unknown as { db: FakeDb };
const { MAX_CLIENTS_PER_ACCOUNTANT } = await import("../src/modules/clients/schema.js");

// Real-format GSTINs with correct check digits (see tests/gstin.test.ts)
const ACME = { name: "Acme Traders", gstin: "27AAPFU0939F1ZV" };
const BHARAT = { name: "Bharat Steels", gstin: "29AAGCB7383J1Z4" };
const DELHI = { name: "Delhi Foods", gstin: "07AAACR5055K1Z9" };

// an agent keeps the login cookie between requests, like a browser
const loggedIn = async (email = "ravi@example.in", role: "accountant" | "owner" = "accountant") => {
  const agent = request.agent(app);
  await agent.post("/api/auth/signup").send({ role, email, password: "correct-horse-battery" });
  return agent;
};

beforeEach(() => db.reset());

describe("logged out", () => {
  it.each([
    ["get", "/api/clients"],
    ["post", "/api/clients"],
    ["get", "/api/clients/00000000-0000-4000-8000-000000000000"],
    ["patch", "/api/clients/00000000-0000-4000-8000-000000000000"],
    ["put", "/api/me/current-client"],
  ] as const)("%s %s answers 401", async (method, path) => {
    const res = await request(app)[method](path).send({});
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: "Please log in to continue." });
  });
});

describe("POST /api/clients", () => {
  it("adds a client, with state and PAN taken from the GSTIN", async () => {
    const agent = await loggedIn();
    const res = await agent.post("/api/clients").send({ name: "  Acme Traders ", gstin: " 27aapfu0939f1zv" });

    expect(res.status).toBe(201);
    expect(res.body.client).toEqual({
      id: expect.any(String),
      name: "Acme Traders",
      gstin: "27AAPFU0939F1ZV",
      stateCode: "27",
      stateName: "Maharashtra",
      pan: "AAPFU0939F",
      status: "Not started",
      createdAt: expect.any(String),
    });
    expect(db.client.rows[0].ownerId).toBe(db.user.rows[0].id);
  });

  it("makes the first client the picked one", async () => {
    const agent = await loggedIn();
    const first = await agent.post("/api/clients").send(ACME);
    await agent.post("/api/clients").send(BHARAT);

    const me = await agent.get("/api/auth/me");
    expect(me.body.user.currentClientId).toBe(first.body.client.id);
  });

  it.each([
    [{ name: "A", gstin: ACME.gstin }, "Use at least 2 characters for the business name"],
    [{ name: "x".repeat(121), gstin: ACME.gstin }, "Use at most 120 characters for the business name"],
    [{ gstin: ACME.gstin }, "Enter the business name"],
    [{ name: "Acme", gstin: "27AAPFU0939F1ZW" }, "The last character doesn't match the rest. Check for a typo."],
    [{ name: "Acme", gstin: "27AAPFU0939F1Z" }, "A GSTIN has 15 characters. This one has 14."],
    [{ name: "Acme", gstin: "40AAPFU0939F1ZV" }, "40 isn't a GST state code. Check the first two digits."],
    [{ name: "Acme" }, "Enter the GSTIN"],
  ])("answers 400 for %j", async (body, error) => {
    const agent = await loggedIn();
    const res = await agent.post("/api/clients").send(body);

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error });
    expect(db.client.rows).toHaveLength(0);
  });

  it("refuses the same GSTIN twice for one user, in any letter case", async () => {
    const agent = await loggedIn();
    await agent.post("/api/clients").send(ACME);
    const res = await agent.post("/api/clients").send({ name: "Acme again", gstin: ACME.gstin.toLowerCase() });

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: "You've already added this GSTIN." });
  });

  it("lets two different users add the same GSTIN (two firms, one business)", async () => {
    const ravi = await loggedIn("ravi@example.in");
    const meera = await loggedIn("meera@example.in");

    expect((await ravi.post("/api/clients").send(ACME)).status).toBe(201);
    expect((await meera.post("/api/clients").send(ACME)).status).toBe(201);
  });

  it("gives a business owner exactly one business", async () => {
    const owner = await loggedIn("owner@example.in", "owner");
    expect((await owner.post("/api/clients").send(ACME)).status).toBe(201);

    const second = await owner.post("/api/clients").send(BHARAT);
    expect(second.status).toBe(409);
    expect(second.body).toEqual({ error: "Your account already has a business." });
    expect(db.client.rows).toHaveLength(1);
  });

  it(`stops an accountant at ${MAX_CLIENTS_PER_ACCOUNTANT} clients`, async () => {
    const agent = await loggedIn();
    const ownerId = db.user.rows[0].id;
    for (let i = 0; i < MAX_CLIENTS_PER_ACCOUNTANT; i++) {
      db.client.rows.push({ id: `c${i}`, ownerId, name: `Client ${i}`, gstin: `G${i}`, createdAt: new Date() });
    }

    const res = await agent.post("/api/clients").send(ACME);
    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/limit of 500 clients/);
  });
});

describe("GET /api/clients", () => {
  it("lists only my clients, newest first", async () => {
    const ravi = await loggedIn("ravi@example.in");
    const meera = await loggedIn("meera@example.in");
    await ravi.post("/api/clients").send(ACME);
    await ravi.post("/api/clients").send(BHARAT);
    await meera.post("/api/clients").send(DELHI);

    const res = await ravi.get("/api/clients");
    expect(res.status).toBe(200);
    expect(res.body.clients.map((c: { name: string }) => c.name)).toEqual(["Bharat Steels", "Acme Traders"]);
    expect(res.body.clients.every((c: { status: string }) => c.status === "Not started")).toBe(true);
  });

  it.each([
    ["acme", ["Acme Traders"]], // part of a name, any case
    ["STEEL", ["Bharat Steels"]],
    ["27aapfu", ["Acme Traders"]], // part of a GSTIN, any case
    ["AAGC B738", ["Bharat Steels"]], // GSTIN typed with a space
    ["nothing like this", []],
  ])("searches by name or GSTIN: %j", async (q, names) => {
    const agent = await loggedIn();
    await agent.post("/api/clients").send(ACME);
    await agent.post("/api/clients").send(BHARAT);

    const res = await agent.get("/api/clients").query({ q });
    expect(res.body.clients.map((c: { name: string }) => c.name)).toEqual(names);
  });
});

describe("GET and PATCH /api/clients/:id", () => {
  it("opens one of my clients", async () => {
    const agent = await loggedIn();
    const { body } = await agent.post("/api/clients").send(ACME);

    const res = await agent.get(`/api/clients/${body.client.id}`);
    expect(res.status).toBe(200);
    expect(res.body.client.name).toBe("Acme Traders");
  });

  it("renames a client and changes its GSTIN (state and PAN follow)", async () => {
    const agent = await loggedIn();
    const { body } = await agent.post("/api/clients").send(ACME);

    const renamed = await agent.patch(`/api/clients/${body.client.id}`).send({ name: "Acme Traders Pvt Ltd" });
    expect(renamed.status).toBe(200);
    expect(renamed.body.client.name).toBe("Acme Traders Pvt Ltd");

    const moved = await agent.patch(`/api/clients/${body.client.id}`).send({ gstin: DELHI.gstin });
    expect(moved.body.client).toMatchObject({ gstin: DELHI.gstin, stateCode: "07", stateName: "Delhi", pan: "AAACR5055K" });
  });

  it("checks PATCH input like POST", async () => {
    const agent = await loggedIn();
    const { body } = await agent.post("/api/clients").send(ACME);
    await agent.post("/api/clients").send(BHARAT);

    const empty = await agent.patch(`/api/clients/${body.client.id}`).send({});
    expect(empty.status).toBe(400);
    const badDigit = await agent.patch(`/api/clients/${body.client.id}`).send({ gstin: "27AAPFU0939F1ZW" });
    expect(badDigit.status).toBe(400);
    const taken = await agent.patch(`/api/clients/${body.client.id}`).send({ gstin: BHARAT.gstin });
    expect(taken.status).toBe(409);
    expect(taken.body).toEqual({ error: "You've already added this GSTIN." });
  });
});

describe("PUT /api/me/current-client", () => {
  it("remembers the picked client across logins", async () => {
    const agent = await loggedIn();
    await agent.post("/api/clients").send(ACME);
    const bharat = (await agent.post("/api/clients").send(BHARAT)).body.client;

    const res = await agent.put("/api/me/current-client").send({ clientId: bharat.id });
    expect(res.status).toBe(200);
    expect(res.body.client.id).toBe(bharat.id);

    // log out and in again: still picked
    await agent.post("/api/auth/logout");
    await agent.post("/api/auth/login").send({ email: "ravi@example.in", password: "correct-horse-battery" });
    const me = await agent.get("/api/auth/me");
    expect(me.body.user.currentClientId).toBe(bharat.id);
  });

  it("answers 400 without a clientId", async () => {
    const agent = await loggedIn();
    const res = await agent.put("/api/me/current-client").send({});
    expect(res.status).toBe(400);
  });
});

describe("another user's client", () => {
  // Meera knows the id of Ravi's client. Every route must act as if it doesn't exist.
  const setUp = async () => {
    const ravi = await loggedIn("ravi@example.in");
    const meera = await loggedIn("meera@example.in");
    const { body } = await ravi.post("/api/clients").send(ACME);
    return { ravi, meera, id: body.client.id as string };
  };
  const NOT_FOUND = { error: "Client not found." };

  it("can't be opened (404, not 403)", async () => {
    const { meera, id } = await setUp();
    const res = await meera.get(`/api/clients/${id}`);
    expect(res.status).toBe(404);
    expect(res.body).toEqual(NOT_FOUND);
  });

  it("can't be changed", async () => {
    const { meera, id } = await setUp();
    const res = await meera.patch(`/api/clients/${id}`).send({ name: "Hijacked" });
    expect(res.status).toBe(404);
    expect(res.body).toEqual(NOT_FOUND);
    expect(db.client.rows[0].name).toBe("Acme Traders");
  });

  it("can't be picked as the current client", async () => {
    const { meera, id } = await setUp();
    const res = await meera.put("/api/me/current-client").send({ clientId: id });
    expect(res.status).toBe(404);
    expect(res.body).toEqual(NOT_FOUND);
    expect(db.user.rows.find((u) => u.email === "meera@example.in")?.currentClientId).toBeNull();
  });

  it("doesn't show up in lists or searches", async () => {
    const { meera } = await setUp();
    expect((await meera.get("/api/clients")).body.clients).toEqual([]);
    expect((await meera.get("/api/clients").query({ q: "acme" })).body.clients).toEqual([]);
  });

  it("looks the same as an id that doesn't exist or isn't an id", async () => {
    const { meera } = await setUp();
    for (const id of ["00000000-0000-4000-8000-000000000000", "not-a-uuid", "1' OR '1'='1"]) {
      const res = await meera.get(`/api/clients/${encodeURIComponent(id)}`);
      expect(res.status).toBe(404);
      expect(res.body).toEqual(NOT_FOUND);
    }
  });
});
