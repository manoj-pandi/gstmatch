import express from "express";
import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../src/db.js", async () => {
  const { createFakeDb } = await import("./helpers/fakeDb.js");
  return { db: createFakeDb(), isDbUp: vi.fn().mockResolvedValue(true) };
});

const { app } = await import("../src/app.js");
const { env } = await import("../src/config/env.js");
const { errorHandler } = await import("../src/middleware/errorHandler.js");
const { HttpError } = await import("../src/lib/httpError.js");

// A tiny app with routes that fail on purpose, behind the real error handler.
const makeFailingApp = () => {
  const failing = express();
  failing.get("/http-error", () => {
    throw new HttpError(403, "You can't open this client");
  });
  failing.get("/crash", () => {
    throw Object.assign(new Error("connect ECONNREFUSED 10.0.0.5:5432 at /srv/app/db.ts:12"), { code: "ECONNREFUSED" });
  });
  failing.get("/bug", () => {
    throw new Error("Invalid `db.user.findUnique()` invocation in src/modules/auth/service.ts:49");
  });
  // the two errors seen on a slow office network, shaped like the real ones
  failing.get("/prisma-unreachable", () => {
    throw Object.assign(new Error("Invalid `db.user.findUnique()` invocation: Can't reach database server"), {
      code: "P1001",
      meta: { driverAdapterError: { cause: { kind: "DatabaseNotReachable" } } },
    });
  });
  failing.get("/connect-timeout", () => {
    throw new Error("Connection terminated due to connection timeout", {
      cause: new Error("Connection terminated unexpectedly"),
    });
  });
  failing.use(errorHandler);
  return failing;
};

describe("unknown routes", () => {
  it("answer 404 with the { error } shape", async () => {
    const res = await request(app).get("/api/does-not-exist");

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Not found: GET /api/does-not-exist" });
  });
});

describe("request id", () => {
  it("is added to every response", async () => {
    const res = await request(app).get("/api/health");
    expect(res.headers["x-request-id"]).toMatch(/^[\w-]+$/);
  });

  it("reuses a safe id from upstream and ignores an unsafe one", async () => {
    const safe = await request(app).get("/api/health").set("X-Request-Id", "render-abc-123");
    expect(safe.headers["x-request-id"]).toBe("render-abc-123");

    const unsafe = await request(app).get("/api/health").set("X-Request-Id", "bad id <script>");
    expect(unsafe.headers["x-request-id"]).not.toContain("script");
  });
});

describe("error handler", () => {
  const originalNodeEnv = env.NODE_ENV;
  afterEach(() => {
    env.NODE_ENV = originalNodeEnv;
    vi.restoreAllMocks();
  });

  it("uses the status and message of an HttpError", async () => {
    const res = await request(makeFailingApp()).get("/http-error");

    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: "You can't open this client" });
  });

  it("hides the real message and stack of a crash in production", async () => {
    env.NODE_ENV = "production";
    vi.spyOn(console, "error").mockImplementation(() => {});

    const res = await request(makeFailingApp()).get("/bug");

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: "Something went wrong on our side. Please try again." });
    expect(JSON.stringify(res.body)).not.toMatch(/Invalid|findUnique|service\.ts|stack/);
    // the details still reach the server log
    expect(console.error).toHaveBeenCalled();
  });

  it("hides internal messages while developing too", async () => {
    env.NODE_ENV = "development";
    vi.spyOn(console, "error").mockImplementation(() => {});

    const res = await request(makeFailingApp()).get("/bug");

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: "Something went wrong on our side. Please try again." });
    expect(console.error).toHaveBeenCalled();
  });

  it.each(["production", "development"] as const)(
    "answers 'database unreachable' errors with 503 and no Prisma text (%s)",
    async (nodeEnv) => {
      env.NODE_ENV = nodeEnv;
      vi.spyOn(console, "error").mockImplementation(() => {});

      for (const path of ["/crash", "/prisma-unreachable", "/connect-timeout"]) {
        const res = await request(makeFailingApp()).get(path);

        expect(res.status).toBe(503);
        expect(res.body).toEqual({ error: "Can't reach the server right now. Please try again." });
        expect(JSON.stringify(res.body)).not.toMatch(/Invalid|findUnique|service\.ts|P1001|ECONNREFUSED|terminated/);
      }
      // the full error still reaches the server log
      expect(console.error).toHaveBeenCalledTimes(3);
    },
  );

  it("answers bad JSON with 400", async () => {
    const res = await request(app)
      .post("/api/health")
      .set("Content-Type", "application/json")
      .send("{ not json");

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "The request body isn't valid JSON." });
  });

  it("answers a body over the size limit with 413", async () => {
    const res = await request(app)
      .post("/api/health")
      .set("Content-Type", "application/json")
      .send(JSON.stringify({ text: "x".repeat(200_000) }));

    expect(res.status).toBe(413);
    expect(res.body).toEqual({ error: "The request is too large." });
  });
});
