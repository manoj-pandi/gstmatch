import { PgBoss } from "pg-boss";
import { env } from "../../config/env.js";
import { HttpError } from "../../lib/httpError.js";

// Background jobs with pg-boss. The worker runs inside the API process, so the
// free Render plan needs only one service. Jobs live in Postgres (schema
// "pgboss"): a job queued while the server sleeps is picked up when it wakes.

export const MATCH_QUEUE = "match-period";

// 1 automatic retry after a crash, then the run is marked failed
export const MATCH_RETRY_LIMIT = 1;
// a job still "active" after this long is treated as crashed (server restarted
// mid-run) and retried
const MATCH_EXPIRE_SECONDS = 10 * 60;

export type MatchJobData = { runId: string };
export type MatchJobHandler = (data: MatchJobData, attempt: { retryCount: number; retryLimit: number }) => Promise<void>;

// Module 6: one job per AI-read bill, and an hourly sweep of expired bill files
export const BILL_QUEUE = "read-bill";
export const CLEANUP_QUEUE = "bill-files-cleanup";
// a 429 or 5xx from Gemini is retried with growing gaps (about 15 s, 30 s, 60 s), then "couldn't read"
export const BILL_RETRY_LIMIT = 3;
// one bill at a time with a short gap keeps us inside the free tier's few requests a minute
const BILL_GAP_MS = 4_000;
export type BillJobData = { fileId: string };
export type BillJobHandler = (data: BillJobData, attempt: { retryCount: number; retryLimit: number }) => Promise<void>;
export type ExtraHandlers = { readBill?: BillJobHandler; cleanup?: () => Promise<void> };

let boss: PgBoss | null = null;
let ready = false;
let retryTimer: NodeJS.Timeout | undefined;

const errorSummary = (error: unknown) => {
  const e = error as { code?: string; message?: string } | null;
  // never log a connection string, even if a driver puts one in a message
  return (e?.code ?? e?.message ?? "unknown error").replace(/postgres(ql)?:\/\/\S+/gi, "[url]");
};

// pg-boss uses the pg driver. With plain sslmode=require, pg checks the
// certificate chain fully and Supabase's pooler fails that check
// (SELF_SIGNED_CERT_IN_CHAIN). uselibpqcompat=true makes sslmode mean what it
// means in psql: encrypted, without that strict check. Added here if missing,
// so either form of DIRECT_URL works.
export const queueConnectionString = (url: string) => {
  try {
    const parsed = new URL(url);
    if (parsed.searchParams.has("sslmode") && !parsed.searchParams.has("uselibpqcompat")) {
      parsed.searchParams.set("uselibpqcompat", "true");
    }
    return parsed.toString();
  } catch {
    return url;
  }
};

const connect = async (handler: MatchJobHandler, extra: ExtraHandlers) => {
  const instance = new PgBoss({
    // a session connection: pg-boss holds locks and uses advisory locks, which
    // Supabase's transaction pooler (DATABASE_URL) can't provide
    connectionString: queueConnectionString(env.DIRECT_URL),
    schema: "pgboss",
    // the free database allows few connections; the app's own pool uses 5
    max: 3,
    connectionTimeoutMillis: 15_000,
  });
  // without a listener a dropped connection would crash the process
  instance.on("error", (error) => console.warn(`[jobs] ${errorSummary(error)}`));

  await instance.start();
  if (!(await instance.getQueue(MATCH_QUEUE))) {
    await instance.createQueue(MATCH_QUEUE, {
      // only one job per period queued or running at a time (singletonKey = periodId)
      policy: "exclusive",
      retryLimit: MATCH_RETRY_LIMIT,
      retryDelay: 5,
      expireInSeconds: MATCH_EXPIRE_SECONDS,
    });
  }
  await instance.work<MatchJobData>(MATCH_QUEUE, { batchSize: 1, pollingIntervalSeconds: 2 }, async ([job]) => {
    if (!job) return;
    await handler(job.data, { retryCount: job.retryCount, retryLimit: MATCH_RETRY_LIMIT });
  });

  const { readBill, cleanup } = extra;
  if (readBill) {
    if (!(await instance.getQueue(BILL_QUEUE))) {
      await instance.createQueue(BILL_QUEUE, { retryLimit: BILL_RETRY_LIMIT, retryDelay: 15, retryBackoff: true, retryDelayMax: 120, expireInSeconds: 180 });
    }
    await instance.work<BillJobData>(BILL_QUEUE, { batchSize: 1, pollingIntervalSeconds: 2 }, async ([job]) => {
      if (!job) return;
      try {
        await readBill(job.data, { retryCount: job.retryCount, retryLimit: BILL_RETRY_LIMIT });
      } finally {
        await new Promise((resolve) => setTimeout(resolve, BILL_GAP_MS));
      }
    });
  }
  if (cleanup) {
    if (!(await instance.getQueue(CLEANUP_QUEUE))) await instance.createQueue(CLEANUP_QUEUE, { retryLimit: 0 });
    // every hour; files expire 23 h after upload, so none is kept past 24 h
    await instance.schedule(CLEANUP_QUEUE, "17 * * * *");
    await instance.work(CLEANUP_QUEUE, { batchSize: 1 }, async () => cleanup());
  }
  return instance;
};

// Starts in the background and keeps trying every 30 s if the database is out
// of reach (flaky network, or Supabase still waking up). The API answers the
// whole time; only "Start matching" waits for the queue.
export const startQueue = (handler: MatchJobHandler, extra: ExtraHandlers = {}) => {
  const attempt = async () => {
    try {
      boss = await connect(handler, extra);
      ready = true;
      console.log("[jobs] queue started");
    } catch (error) {
      console.warn(`[jobs] couldn't start the queue (${errorSummary(error)}), retrying in 30 s`);
      await boss?.stop({ graceful: false }).catch(() => {});
      boss = null;
      retryTimer = setTimeout(attempt, 30_000);
    }
  };
  void attempt();
};

export const stopQueue = async () => {
  clearTimeout(retryTimer);
  ready = false;
  // graceful: let a running match finish (or hit the shutdown timeout); it is
  // retried after a restart if it didn't
  await boss?.stop({ graceful: true, timeout: 8_000 }).catch(() => {});
  boss = null;
};

export const sendMatchJob = async (periodId: string, runId: string) => {
  if (!boss || !ready) throw new HttpError(503, "Matching can't start right now. Please try again in a minute.");
  return boss.send(MATCH_QUEUE, { runId } satisfies MatchJobData, { singletonKey: periodId });
};

// A bill waits in the queue until a reader is free. Not throwing when the queue
// is down: the bill stays "reading" and readStuckBills() queues it later.
export const sendBillJob = async (fileId: string) => {
  if (!boss || !ready) return null;
  return boss.send(BILL_QUEUE, { fileId } satisfies BillJobData, { singletonKey: fileId });
};

export const queueReady = () => Boolean(boss && ready);
