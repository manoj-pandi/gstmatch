import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Replace the real database module, so these tests never need Postgres.
vi.mock("../src/db.js", async () => {
  const { createFakeDb } = await import("./helpers/fakeDb.js");
  return { db: createFakeDb(), isDbUp: vi.fn() };
});

const { isDbUp } = await import("../src/db.js");
const { app } = await import("../src/app.js");
const { version } = await import("../src/lib/version.js");

describe("GET /api/health", () => {
  beforeEach(() => vi.mocked(isDbUp).mockReset());

  it("reports the database as up", async () => {
    vi.mocked(isDbUp).mockResolvedValue(true);

    const res = await request(app).get("/api/health");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true, db: "up", version });
    expect(res.headers["cache-control"]).toBe("no-store");
  });

  it("still answers 200 when the database is down", async () => {
    vi.mocked(isDbUp).mockResolvedValue(false);

    const res = await request(app).get("/api/health");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true, db: "down", version });
  });
});
