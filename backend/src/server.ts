import { app } from "./app.js";
import { env } from "./config/env.js";
import { disconnectDb } from "./db.js";
import { startQueue, stopQueue } from "./modules/matching/queue.js";
import { processRun } from "./modules/matching/service.js";

const server = app.listen(env.PORT, () => {
  console.log(`API running on http://localhost:${env.PORT} (${env.NODE_ENV})`);
});

// The matching worker runs in this process. It starts in the background, so
// the API answers even while the queue is still connecting.
startQueue((data, attempt) => processRun(data.runId, attempt));

// Render sends SIGTERM before replacing the server on each deploy. Stop taking
// new requests, let running ones finish, then close the database connections.
const shutdown = (signal: string) => {
  console.log(`${signal} received, shutting down`);
  // don't wait forever if a request hangs
  setTimeout(() => process.exit(1), 10_000).unref();
  server.close(async () => {
    await stopQueue();
    await disconnectDb();
    process.exit(0);
  });
};

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
