// How we tell "the database couldn't be reached" apart from "a query failed".
// Shapes checked against pg 8.23 + @prisma/adapter-pg 7.10:
// - connect timeout: plain Error "Connection terminated due to connection timeout"
//   (cause: "Connection terminated unexpectedly")
// - DNS failure / refused: Prisma P1001, meta.driverAdapterError.cause.kind "DatabaseNotReachable"
// - raw socket errors from pg carry a Node code such as ENOTFOUND or ECONNRESET

export const DB_UNAVAILABLE_MESSAGE = "Can't reach the server right now. Please try again.";

// Network failures while opening a connection
const NETWORK_CODES = new Set([
  "ENOTFOUND", // DNS lookup failed
  "EAI_AGAIN", // DNS server didn't answer in time
  "ECONNREFUSED",
  "ECONNRESET",
  "ETIMEDOUT",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "EPIPE",
]);

const NETWORK_MESSAGES = [
  "Connection terminated due to connection timeout", // pg-pool connect timeout
  "Connection terminated unexpectedly",
  "timeout expired", // pg client connect timeout
];

// P1001 can't reach, P1002 timed out, P1017 server closed the connection, P2024 no free pool connection
const PRISMA_CODES = new Set(["P1001", "P1002", "P1017", "P2024"]);

// Error kinds the Prisma pg adapter reports for a lost or missing connection
const ADAPTER_KINDS = new Set(["DatabaseNotReachable", "SocketTimeout", "ConnectionClosed"]);

// Postgres itself saying "not now": too many connections, shutting down, starting up
const POSTGRES_UNAVAILABLE_CODES = new Set(["53300", "57P01", "57P03"]);

type ErrorLike = { code?: unknown; kind?: unknown; message?: unknown; cause?: unknown; meta?: unknown };

// The error, its causes and Prisma's wrapped adapter error, as a flat list.
const errorChain = (error: unknown): ErrorLike[] => {
  const found: ErrorLike[] = [];
  const queue: unknown[] = [error];
  while (queue.length > 0 && found.length < 10) {
    const item = queue.shift();
    if (!item || typeof item !== "object" || found.includes(item as ErrorLike)) continue;
    const e = item as ErrorLike;
    found.push(e);
    queue.push(e.cause, (e.meta as { driverAdapterError?: unknown } | undefined)?.driverAdapterError);
  }
  return found;
};

const isNetworkFailure = (e: ErrorLike) =>
  (typeof e.code === "string" && NETWORK_CODES.has(e.code)) ||
  (typeof e.message === "string" && NETWORK_MESSAGES.includes(e.message));

// Narrow rule for the retry: a network failure while *connecting*. Errors
// from Postgres itself (wrong password, bad SQL, unique violation) carry a
// "severity" and are never retried.
export const isConnectFailure = (error: unknown): boolean => {
  const chain = errorChain(error);
  if (chain.some((e) => "severity" in e)) return false;
  return chain.some(isNetworkFailure);
};

// Broad rule for the reply: anything that means the database is out of reach.
export const isDbUnavailable = (error: unknown): boolean =>
  errorChain(error).some(
    (e) =>
      isNetworkFailure(e) ||
      (typeof e.code === "string" && (PRISMA_CODES.has(e.code) || POSTGRES_UNAVAILABLE_CODES.has(e.code))) ||
      (typeof e.kind === "string" && ADAPTER_KINDS.has(e.kind)),
  );

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type RetryOptions = {
  delayMs?: number;
  onRetry?: (error: unknown) => void;
};

// Opens a connection, trying a second time after a short pause if the first
// attempt hit a network failure. Only ever wrap the *connect* step with this:
// nothing has been sent to the database yet, so retrying can't run a write twice.
export const connectWithRetry = async <T>(connect: () => Promise<T>, { delayMs = 300, onRetry }: RetryOptions = {}) => {
  try {
    return await connect();
  } catch (error) {
    if (!isConnectFailure(error)) throw error;
    onRetry?.(error);
    await sleep(delayMs);
    return connect();
  }
};
