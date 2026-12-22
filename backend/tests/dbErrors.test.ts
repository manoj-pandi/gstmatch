import pg from "pg";
import { afterEach, describe, expect, it, vi } from "vitest";
import { connectWithRetry, isConnectFailure, isDbUnavailable } from "../src/lib/dbErrors.js";

// Errors shaped like the real ones from pg 8 and @prisma/adapter-pg 7.
const connectTimeout = () =>
  new Error("Connection terminated due to connection timeout", {
    cause: new Error("Connection terminated unexpectedly"),
  });
const dnsFailure = () => Object.assign(new Error("getaddrinfo ENOTFOUND db.example"), { code: "ENOTFOUND" });
const prismaUnreachable = () =>
  Object.assign(new Error("\nInvalid `db.user.findUnique()` invocation in\nsrc/modules/auth/service.ts:49"), {
    code: "P1001",
    meta: { driverAdapterError: { message: "DatabaseNotReachable", cause: { kind: "DatabaseNotReachable" } } },
  });
// Errors from Postgres itself carry a severity and a SQLSTATE code
const wrongPassword = () =>
  Object.assign(new Error('password authentication failed for user "postgres"'), { code: "28P01", severity: "FATAL" });
const uniqueViolation = () => Object.assign(new Error("Unique constraint failed"), { code: "P2002" });

describe("connectWithRetry", () => {
  it("retries a connect timeout once, then succeeds", async () => {
    const connect = vi.fn().mockRejectedValueOnce(connectTimeout()).mockResolvedValueOnce("client");
    const onRetry = vi.fn();

    await expect(connectWithRetry(connect, { delayMs: 0, onRetry })).resolves.toBe("client");
    expect(connect).toHaveBeenCalledTimes(2);
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("retries a DNS failure once", async () => {
    const connect = vi.fn().mockRejectedValueOnce(dnsFailure()).mockResolvedValueOnce("client");
    await expect(connectWithRetry(connect, { delayMs: 0 })).resolves.toBe("client");
    expect(connect).toHaveBeenCalledTimes(2);
  });

  it("gives up after one retry", async () => {
    const connect = vi.fn().mockRejectedValue(connectTimeout());
    await expect(connectWithRetry(connect, { delayMs: 0 })).rejects.toThrow("connection timeout");
    expect(connect).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["a wrong password", wrongPassword],
    ["a unique violation", uniqueViolation],
    ["a plain bug", () => new TypeError("x is undefined")],
  ])("never retries %s", async (_name, makeError) => {
    const connect = vi.fn().mockRejectedValue(makeError());
    await expect(connectWithRetry(connect, { delayMs: 0 })).rejects.toBeDefined();
    expect(connect).toHaveBeenCalledTimes(1);
  });
});

describe("error rules", () => {
  it("treats network failures while connecting as retryable", () => {
    expect(isConnectFailure(connectTimeout())).toBe(true);
    expect(isConnectFailure(dnsFailure())).toBe(true);
    expect(isConnectFailure(wrongPassword())).toBe(false);
    expect(isConnectFailure(uniqueViolation())).toBe(false);
  });

  it("recognises every 'database out of reach' shape", () => {
    expect(isDbUnavailable(connectTimeout())).toBe(true);
    expect(isDbUnavailable(dnsFailure())).toBe(true);
    expect(isDbUnavailable(prismaUnreachable())).toBe(true);
    expect(isDbUnavailable(Object.assign(new Error("pool"), { code: "P2024" }))).toBe(true);
  });

  it("leaves ordinary errors alone", () => {
    expect(isDbUnavailable(uniqueViolation())).toBe(false);
    expect(isDbUnavailable(wrongPassword())).toBe(false);
    expect(isDbUnavailable(new Error("boom"))).toBe(false);
    expect(isDbUnavailable(undefined)).toBe(false);
  });
});

describe("RetryingPool (the pool db.ts uses)", () => {
  afterEach(() => vi.restoreAllMocks());

  // A stand-in for a pg client: enough for pool.query() to run one query.
  const fakeClient = () =>
    ({
      query: vi.fn((_text: string, _values: unknown, cb: (err?: Error, res?: unknown) => void) => cb(undefined, { rows: [{ ok: 1 }] })),
      once: vi.fn(),
      removeListener: vi.fn(),
      release: vi.fn(),
    }) as unknown as pg.PoolClient;

  const loadPool = async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { RetryingPool } = await import("../src/db.js");
    return new RetryingPool({ connectionString: "postgresql://u:p@localhost:5432/db" });
  };

  it("retries connect() once for Prisma transactions (promise form)", async () => {
    const client = fakeClient();
    const base = vi
      .spyOn(pg.Pool.prototype, "connect")
      .mockImplementationOnce(() => Promise.reject(connectTimeout()))
      .mockImplementationOnce(() => Promise.resolve(client));
    const pool = await loadPool();

    await expect(pool.connect()).resolves.toBe(client);
    expect(base).toHaveBeenCalledTimes(2);
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining("retrying once"));
  });

  it("retries the connect inside pool.query(), and sends the query only once", async () => {
    const client = fakeClient();
    vi.spyOn(pg.Pool.prototype, "connect")
      .mockImplementationOnce(() => Promise.reject(dnsFailure()))
      .mockImplementationOnce(() => Promise.resolve(client));
    const pool = await loadPool();

    await expect(pool.query("SELECT 1")).resolves.toEqual({ rows: [{ ok: 1 }] });
    expect(client.query).toHaveBeenCalledTimes(1);
  });

  it("doesn't retry a wrong password", async () => {
    const base = vi.spyOn(pg.Pool.prototype, "connect").mockImplementation(() => Promise.reject(wrongPassword()));
    const pool = await loadPool();

    await expect(pool.query("SELECT 1")).rejects.toThrow("password authentication failed");
    expect(base).toHaveBeenCalledTimes(1);
  });
});
