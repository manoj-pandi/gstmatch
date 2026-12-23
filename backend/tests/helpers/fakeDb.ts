import { randomUUID } from "node:crypto";

// A tiny in-memory stand-in for the Prisma client, so tests run without Postgres.
// It supports only the calls our code makes: findUnique, findFirst, findMany,
// count, create, update and updateMany; where-filters with equality, OR,
// { contains, mode: "insensitive" } and compound keys like ownerId_gstin;
// { increment: n } updates; orderBy createdAt; $transaction and $queryRaw.

type Row = Record<string, unknown>;
type Where = Record<string, unknown>;
type Filter = { contains?: string; mode?: "insensitive" };

const isFilter = (value: unknown): value is Filter =>
  typeof value === "object" && value !== null && !(value instanceof Date) && "contains" in value;

const matches = (row: Row, where: Where): boolean =>
  Object.entries(where).every(([key, value]) => {
    if (key === "OR") return (value as Where[]).some((part) => matches(row, part));
    if (isFilter(value)) {
      const cell = String(row[key] ?? "");
      const needle = value.contains ?? "";
      return value.mode === "insensitive" ? cell.toLowerCase().includes(needle.toLowerCase()) : cell.includes(needle);
    }
    // compound unique key, e.g. { ownerId_gstin: { ownerId, gstin } }
    if (key.includes("_") && typeof value === "object" && value !== null) return matches(row, value as Where);
    return row[key] === value;
  });

const applyData = (row: Row, data: Row) => {
  for (const [key, value] of Object.entries(data)) {
    const increment = (value as { increment?: number } | null)?.increment;
    row[key] = typeof increment === "number" ? (row[key] as number) + increment : value;
  }
  row.updatedAt = new Date();
};

// copies, so code under test can't change stored rows without calling update
const copy = (row: Row | undefined) => (row ? { ...row } : null);

// Each unique key is one column or a list of columns (like @@unique([a, b])).
const makeTable = (defaults: () => Row, uniqueKeys: (string | string[])[]) => {
  const rows: Row[] = [];

  const clashes = (row: Row, others: Row[]) =>
    uniqueKeys.some((key) => {
      const columns = Array.isArray(key) ? key : [key];
      if (columns.some((column) => row[column] == null)) return false;
      return others.some((other) => columns.every((column) => other[column] === row[column]));
    });
  const uniqueViolation = () => Object.assign(new Error("Unique constraint failed"), { code: "P2002" });

  return {
    rows,
    findUnique: async ({ where }: { where: Where }) => copy(rows.find((row) => matches(row, where))),
    findFirst: async ({ where }: { where: Where }) => copy(rows.find((row) => matches(row, where))),
    findMany: async ({ where = {}, orderBy, take }: { where?: Where; orderBy?: { createdAt?: "asc" | "desc" }; take?: number }) => {
      const found = rows.filter((row) => matches(row, where));
      if (orderBy?.createdAt) {
        const sign = orderBy.createdAt === "desc" ? -1 : 1;
        found.sort((a, b) => sign * ((a.createdAt as Date).getTime() - (b.createdAt as Date).getTime()));
      }
      return found.slice(0, take).map((row) => ({ ...row }));
    },
    count: async ({ where = {} }: { where?: Where } = {}) => rows.filter((row) => matches(row, where)).length,
    create: async ({ data }: { data: Row }) => {
      const row = { ...defaults(), ...data };
      // behave like a unique index in Postgres
      if (clashes(row, rows)) throw uniqueViolation();
      rows.push(row);
      return copy(row);
    },
    update: async ({ where, data }: { where: Where; data: Row }) => {
      const row = rows.find((candidate) => matches(candidate, where));
      if (!row) throw Object.assign(new Error("Record not found"), { code: "P2025" });
      if (clashes({ ...row, ...data }, rows.filter((other) => other !== row))) throw uniqueViolation();
      applyData(row, data);
      return copy(row);
    },
    updateMany: async ({ where, data }: { where: Where; data: Row }) => {
      const hits = rows.filter((row) => matches(row, where));
      hits.forEach((row) => applyData(row, data));
      return { count: hits.length };
    },
  };
};

// Rows created in the same millisecond still sort newest-first, like Postgres timestamps would.
let clock = Date.now();
const nextDate = () => new Date(++clock);

export const createFakeDb = () => {
  const user = makeTable(
    () => ({
      id: randomUUID(),
      passwordHash: null,
      name: null,
      googleId: null,
      emailVerifiedAt: null,
      sessionVersion: 0,
      currentClientId: null,
      createdAt: nextDate(),
      updatedAt: new Date(),
    }),
    ["email", "googleId"],
  );
  const passwordResetToken = makeTable(() => ({ id: randomUUID(), usedAt: null, createdAt: nextDate() }), ["tokenHash"]);
  const client = makeTable(() => ({ id: randomUUID(), createdAt: nextDate(), updatedAt: new Date() }), [["ownerId", "gstin"]]);

  const reset = () => {
    user.rows.length = 0;
    passwordResetToken.rows.length = 0;
    client.rows.length = 0;
  };

  const fake = {
    user,
    passwordResetToken,
    client,
    reset,
    // tests run one request at a time, so a transaction is just the callback
    $transaction: async <T>(work: (tx: typeof fake) => Promise<T>) => work(fake),
    // only used for row locks (SELECT ... FOR UPDATE), which need nothing here
    $queryRaw: async () => [],
  };
  return fake;
};

export type FakeDb = ReturnType<typeof createFakeDb>;
