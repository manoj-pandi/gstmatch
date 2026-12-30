import { app } from "./app.js";
import { env } from "./config/env.js";
import { disconnectDb } from "./db.js";
import { cleanupBillFiles, readBill, readStuckBills } from "./modules/bills/service.js";
import { startQueue, stopQueue } from "./modules/matching/queue.js";
import { processRun } from "./modules/matching/service.js";

const server = app.listen(env.PORT, () => {
  console.log(`API running on http://localhost:${env.PORT} (${env.NODE_ENV})`);
});

// The matching worker runs in this process. It starts in the background, so
// the API answers even while the queue is still connecting.
// AI bill reading (Module 6) and the hourly bill-file cleanup share the queue.
startQueue((data, attempt) => processRun(data.runId, attempt), {
  readBill: (data, attempt) => readBill(data.fileId, attempt),
  cleanup: async () => {
    await cleanupBillFiles();
  },
});
// bills uploaded while the queue was down get sent once it's had time to start
setTimeout(() => void readStuckBills().catch(() => {}), 60_000).unref();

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
