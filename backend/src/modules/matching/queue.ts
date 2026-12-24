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

const connect = async (handler: MatchJobHandler) => {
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
  return instance;
};

// Starts in the background and keeps trying every 30 s if the database is out
// of reach (flaky network, or Supabase still waking up). The API answers the
// whole time; only "Start matching" waits for the queue.
export const startQueue = (handler: MatchJobHandler) => {
  const attempt = async () => {
    try {
      boss = await connect(handler);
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
