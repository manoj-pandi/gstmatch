import { beforeEach, describe, expect, it, vi } from "vitest";

// pg-boss is replaced by a fake that records what the queue module asks of it.
const fake = vi.hoisted(() => ({
  options: [] as unknown[],
  startError: null as Error | null,
  queues: new Map<string, unknown>(),
  sent: [] as { name: string; data: unknown; options: unknown }[],
  handler: null as null | ((jobs: unknown[]) => Promise<void>),
  workOptions: null as unknown,
  stopped: 0,
}));

vi.mock("pg-boss", () => ({
  PgBoss: class {
    constructor(options: unknown) {
      fake.options.push(options);
    }
    on() {}
    async start() {
      if (fake.startError) throw fake.startError;
    }
    async stop() {
      fake.stopped++;
    }
    async getQueue(name: string) {
      return fake.queues.get(name) ?? null;
    }
    async createQueue(name: string, options: unknown) {
      fake.queues.set(name, options);
    }
    async work(_name: string, options: unknown, handler: (jobs: unknown[]) => Promise<void>) {
      fake.workOptions = options;
      fake.handler = handler;
      return "worker-1";
    }
    async send(name: string, data: unknown, options: unknown) {
      fake.sent.push({ name, data, options });
      return "job-1";
    }
  },
}));

const { MATCH_QUEUE, queueConnectionString, sendMatchJob, startQueue, stopQueue } = await import("../src/modules/matching/queue.js");

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(async () => {
  await stopQueue();
  fake.options.length = 0;
  fake.sent.length = 0;
  fake.queues.clear();
  fake.startError = null;
  fake.handler = null;
});

describe("queue connection string", () => {
  it("adds uselibpqcompat when sslmode is set, so pg accepts Supabase's certificate", () => {
    const url = queueConnectionString("postgresql://u:p@host.example:5432/postgres?sslmode=require");
    expect(new URL(url).searchParams.get("uselibpqcompat")).toBe("true");
    expect(new URL(url).searchParams.get("sslmode")).toBe("require");
  });

  it("leaves a URL that already has it, or has no sslmode, alone", () => {
    const already = "postgresql://u:p@host.example:5432/postgres?uselibpqcompat=true&sslmode=require";
    expect(queueConnectionString(already)).toBe(already);
    const plain = "postgresql://u:p@localhost:5432/postgres";
    expect(queueConnectionString(plain)).toBe(plain);
  });
});

describe("match queue", () => {
  it("won't take a job before the queue has started", async () => {
    await expect(sendMatchJob("period-1", "run-1")).rejects.toMatchObject({ status: 503 });
  });

  it("creates an exclusive queue with one retry, and sends one job per period", async () => {
    startQueue(vi.fn());
    await flush();
    expect(fake.queues.get(MATCH_QUEUE)).toMatchObject({ policy: "exclusive", retryLimit: 1 });
    expect(fake.options[0]).toMatchObject({ schema: "pgboss" });

    await sendMatchJob("period-1", "run-1");
    expect(fake.sent).toEqual([{ name: MATCH_QUEUE, data: { runId: "run-1" }, options: { singletonKey: "period-1" } }]);
  });

  it("hands each job to the handler with its retry count", async () => {
    const handler = vi.fn().mockResolvedValue(undefined);
    startQueue(handler);
    await flush();
    expect(fake.workOptions).toMatchObject({ batchSize: 1 });
    await fake.handler?.([{ id: "j1", data: { runId: "run-9" }, retryCount: 1 }]);
    expect(handler).toHaveBeenCalledWith({ runId: "run-9" }, { retryCount: 1, retryLimit: 1 });
  });

  it("keeps trying to start when the database is out of reach", async () => {
    vi.useFakeTimers();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    fake.startError = Object.assign(new Error("getaddrinfo ENOTFOUND"), { code: "ENOTFOUND" });
    startQueue(vi.fn());
    await vi.advanceTimersByTimeAsync(0);
    await expect(sendMatchJob("p", "r")).rejects.toMatchObject({ status: 503 });

    fake.startError = null;
    await vi.advanceTimersByTimeAsync(30_000);
    await expect(sendMatchJob("p", "r")).resolves.toBe("job-1");
    expect(warn.mock.calls.flat().join(" ")).not.toMatch(/postgres(ql)?:\/\//);
    warn.mockRestore();
    vi.useRealTimers();
  });
});
