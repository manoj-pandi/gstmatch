import { randomUUID } from "node:crypto";

// A tiny in-memory stand-in for the Prisma client, so tests run without Postgres.
// It supports only the calls our code makes: findUnique, create, update and
// updateMany with simple equality filters, plus { increment: n } updates.

type Row = Record<string, unknown>;
type Where = Record<string, unknown>;

const matches = (row: Row, where: Where) => Object.entries(where).every(([key, value]) => row[key] === value);

const applyData = (row: Row, data: Row) => {
  for (const [key, value] of Object.entries(data)) {
    const increment = (value as { increment?: number } | null)?.increment;
    row[key] = typeof increment === "number" ? (row[key] as number) + increment : value;
  }
  row.updatedAt = new Date();
};

// copies, so code under test can't change stored rows without calling update
const copy = (row: Row | undefined) => (row ? { ...row } : null);

const makeTable = (defaults: () => Row, uniqueKeys: string[]) => {
  const rows: Row[] = [];
  return {
    rows,
    findUnique: async ({ where }: { where: Where }) => copy(rows.find((row) => matches(row, where))),
    create: async ({ data }: { data: Row }) => {
      const row = { ...defaults(), ...data };
      // behave like a unique index in Postgres
      if (uniqueKeys.some((key) => row[key] != null && rows.some((other) => other[key] === row[key]))) {
        throw Object.assign(new Error("Unique constraint failed"), { code: "P2002" });
      }
      rows.push(row);
      return copy(row);
    },
    update: async ({ where, data }: { where: Where; data: Row }) => {
      const row = rows.find((candidate) => matches(candidate, where));
      if (!row) throw Object.assign(new Error("Record not found"), { code: "P2025" });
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

export const createFakeDb = () => {
  const user = makeTable(
    () => ({
      id: randomUUID(),
      passwordHash: null,
      name: null,
      googleId: null,
      emailVerifiedAt: null,
      sessionVersion: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
    }),
    ["email", "googleId"],
  );
  const passwordResetToken = makeTable(() => ({ id: randomUUID(), usedAt: null, createdAt: new Date() }), ["tokenHash"]);

  const reset = () => {
    user.rows.length = 0;
    passwordResetToken.rows.length = 0;
  };
  return { user, passwordResetToken, reset };
};

export type FakeDb = ReturnType<typeof createFakeDb>;
