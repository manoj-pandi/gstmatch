import { PrismaPg } from "@prisma/adapter-pg";
import pg from "pg";
import { env } from "./config/env.js";
import { PrismaClient } from "./generated/prisma/client.js";
import { connectWithRetry } from "./lib/dbErrors.js";

type ConnectCallback = (err: Error | undefined, client: pg.PoolClient | undefined, done: (release?: unknown) => void) => void;

// A pg pool that tries once more when opening a connection fails on the
// network. Both pool.query() and Prisma's transactions get their connection
// through connect(), and no SQL has been sent at that point, so a retry can
// never run a write twice. Failures after a query was sent are not retried.
export class RetryingPool extends pg.Pool {
  override connect(): Promise<pg.PoolClient>;
  override connect(callback: ConnectCallback): void;
  override connect(callback?: ConnectCallback): Promise<pg.PoolClient> | void {
    const attempt = connectWithRetry(() => super.connect(), {
      onRetry: (error) => console.warn(`[db] connect failed (${errorSummary(error)}), retrying once`),
    });
    if (!callback) return attempt;
    attempt.then(
      (client) => callback(undefined, client, (release) => client.release(release as Error | boolean | undefined)),
      (error: Error) => callback(error, undefined, () => {}),
    );
  }
}

// Short, secret-free description for the log: a code or message, never the URL.
const errorSummary = (error: unknown) => {
  const e = error as { code?: string; message?: string } | null;
  return e?.code ?? e?.message ?? "unknown error";
};

// The app uses DATABASE_URL, Supabase's transaction pooler, which suits many
// short queries. Migrations use DIRECT_URL instead (see prisma.config.ts).
const pool = new RetryingPool({
  connectionString: env.DATABASE_URL,
  // the free plans allow few connections; one small server needs only a few
  max: 5,
  // slow office Wi-Fi or a far-away region can take several seconds for DNS + TLS
  connectionTimeoutMillis: 10_000,
  // close idle connections ourselves before a router, NAT or the pooler drops
  // them silently, so we don't pick up a dead one for the next request
  idleTimeoutMillis: 30_000,
  // TCP keepalive notices a dead connection while it sits idle
  keepAlive: true,
  keepAliveInitialDelayMillis: 10_000,
  // replace long-lived connections now and then (pooler restarts, network changes)
  maxLifetimeSeconds: 300,
});

// A dropped idle connection emits "error" on the pool; without a listener
// Node would crash the whole process. The pool already threw that connection away.
pool.on("error", (error) => console.warn(`[db] idle connection dropped (${errorSummary(error)})`));

const adapter = new PrismaPg(pool, {
  // $disconnect() should also close our pool
  disposeExternalPool: true,
  // a connection that breaks in the middle of a transaction
  onConnectionError: (error) => console.warn(`[db] connection error (${errorSummary(error)})`),
});

// One client for the whole app: each client opens its own pool of connections.
export const db = new PrismaClient({ adapter });

// A tiny query with a time limit, for /api/health. Any failure means "down".
export const isDbUp = async (timeoutMs = 3_000): Promise<boolean> => {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<false>((resolve) => {
    timer = setTimeout(() => resolve(false), timeoutMs);
  });

  const query = db.$queryRaw`SELECT 1`.then(
    () => true,
    () => false,
  );

  try {
    return await Promise.race([query, timeout]);
  } finally {
    clearTimeout(timer);
  }
};

// Called by server.ts on SIGTERM so open connections close cleanly.
export const disconnectDb = () => db.$disconnect();
