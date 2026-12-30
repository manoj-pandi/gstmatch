import { randomUUID } from "node:crypto";

// A tiny in-memory stand-in for the Prisma client, so tests run without Postgres.
// It supports only the calls our code makes: findUnique, findFirst, findMany,
// count, create, createMany, update, updateMany, deleteMany (findMany with skip/take); where-filters with
// equality, OR, AND, { contains, mode }, { in }, { lt }, { has, hasSome } on lists, compound keys like
// ownerId_gstin and relation filters like { client: { ownerId } };
// { increment: n } updates; orderBy one field or a list ({ sort, nulls } too); cascading deletes like the
// real foreign keys; $transaction and $queryRaw.

type Row = Record<string, unknown>;
type Where = Record<string, unknown>;
type Filter = { contains?: string; mode?: "insensitive"; in?: unknown[]; lt?: Date | number; has?: unknown; hasSome?: unknown[] };

type Table = ReturnType<typeof makeTable>;
const tables = new Map<string, Table>();

const isFilter = (value: unknown): value is Filter =>
  typeof value === "object" &&
  value !== null &&
  !(value instanceof Date) &&
  !Array.isArray(value) &&
  ("contains" in value || "in" in value || "lt" in value || "has" in value || "hasSome" in value);

const compare = (value: unknown) => (value instanceof Date ? value.getTime() : (value as number));

// relations: { name: [other table, foreign key column] }, e.g. { client: ["client", "clientId"] }
type Relations = Record<string, [string, string]>;

const matches = (row: Row, where: Where, relations: Relations): boolean =>
  Object.entries(where).every(([key, value]) => {
    if (key === "OR") return (value as Where[]).some((part) => matches(row, part, relations));
    if (key === "AND") return (value as Where[]).every((part) => matches(row, part, relations));
    if (relations[key]) {
      const [tableName, foreignKey] = relations[key];
      const table = tables.get(tableName);
      const parent = table?.rows.find((candidate) => candidate.id === row[foreignKey]);
      return parent !== undefined && table !== undefined && matches(parent, value as Where, table.relations);
    }
    if (isFilter(value)) {
      if (value.in) return value.in.includes(row[key]);
      if ("has" in value) return ((row[key] as unknown[] | undefined) ?? []).includes(value.has);
      if (value.hasSome) return ((row[key] as unknown[] | undefined) ?? []).some((item) => value.hasSome?.includes(item));
      if (value.lt !== undefined) return compare(row[key]) < compare(value.lt);
      const cell = String(row[key] ?? "");
      const needle = value.contains ?? "";
      return value.mode === "insensitive" ? cell.toLowerCase().includes(needle.toLowerCase()) : cell.includes(needle);
    }
    // compound unique key, e.g. { ownerId_gstin: { ownerId, gstin } }
    if (key.includes("_") && typeof value === "object" && value !== null && !(value instanceof Date)) {
      return matches(row, value as Where, relations);
    }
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

type OrderBy = Record<string, "asc" | "desc" | { sort: "asc" | "desc"; nulls?: "first" | "last" }>;

// Decimals are stored as strings ("8100.00"): compare those as numbers, like Postgres would
const sortValue = (value: unknown) => {
  if (value instanceof Date) return value.getTime();
  if (typeof value === "string" && /^-?\d+(\.\d+)?$/.test(value)) return Number(value);
  return value as string | number;
};

const compareBy = (a: Row, b: Row, field: string, how: OrderBy[string]) => {
  const direction = typeof how === "string" ? how : how.sort;
  const nulls = typeof how === "string" ? (direction === "asc" ? "last" : "first") : (how.nulls ?? "last");
  const x = a[field] ?? null;
  const y = b[field] ?? null;
  if (x === null || y === null) return x === y ? 0 : (x === null) === (nulls === "first") ? -1 : 1;
  const sign = direction === "desc" ? -1 : 1;
  const left = sortValue(x);
  const right = sortValue(y);
  return left < right ? -sign : left > right ? sign : 0;
};

type TableOptions = {
  defaults: () => Row;
  // one column or a list of columns (like @@unique([a, b]))
  uniqueKeys?: (string | string[])[];
  relations?: Relations;
  // deleting a row here also deletes rows there: [table, foreign key] (onDelete: Cascade)
  cascades?: [string, string][];
  // deleting a row here empties the foreign key there: [table, foreign key] (onDelete: SetNull)
  nullifies?: [string, string][];
};

const makeTable = ({ defaults, uniqueKeys = [], relations = {}, cascades = [], nullifies = [] }: TableOptions) => {
  const rows: Row[] = [];

  const clashes = (row: Row, others: Row[]) =>
    uniqueKeys.some((key) => {
      const columns = Array.isArray(key) ? key : [key];
      if (columns.some((column) => row[column] == null)) return false;
      return others.some((other) => columns.every((column) => other[column] === row[column]));
    });
  const uniqueViolation = () => Object.assign(new Error("Unique constraint failed"), { code: "P2002" });

  const remove = (doomed: Row[]) => {
    for (const row of doomed) {
      const index = rows.indexOf(row);
      if (index !== -1) rows.splice(index, 1);
      for (const [tableName, foreignKey] of cascades) {
        const child = tables.get(tableName);
        child?.removeWhere((candidate) => candidate[foreignKey] === row.id);
      }
      for (const [tableName, foreignKey] of nullifies) {
        for (const candidate of tables.get(tableName)?.rows ?? []) if (candidate[foreignKey] === row.id) candidate[foreignKey] = null;
      }
    }
    return doomed.length;
  };

  const insert = (data: Row) => {
    const row = { ...defaults(), ...data };
    // behave like a unique index in Postgres
    if (clashes(row, rows)) throw uniqueViolation();
    rows.push(row);
    return row;
  };

  return {
    rows,
    relations,
    removeWhere: (test: (row: Row) => boolean) => remove(rows.filter(test)),
    findUnique: async ({ where }: { where: Where }) => copy(rows.find((row) => matches(row, where, relations))),
    findFirst: async ({ where }: { where: Where }) => copy(rows.find((row) => matches(row, where, relations))),
    findMany: async ({ where = {}, orderBy, skip = 0, take }: { where?: Where; orderBy?: OrderBy | OrderBy[]; skip?: number; take?: number }) => {
      const found = rows.filter((row) => matches(row, where, relations));
      const order = (Array.isArray(orderBy) ? orderBy : orderBy ? [orderBy] : []).flatMap((part) => Object.entries(part));
      if (order.length) found.sort((a, b) => order.reduce((result, [field, how]) => result || compareBy(a, b, field, how), 0));
      return found.slice(skip, take === undefined ? undefined : skip + take).map((row) => ({ ...row }));
    },
    count: async ({ where = {} }: { where?: Where } = {}) => rows.filter((row) => matches(row, where, relations)).length,
    create: async ({ data }: { data: Row }) => copy(insert(data)),
    createMany: async ({ data }: { data: Row[] }) => {
      data.forEach(insert);
      return { count: data.length };
    },
    update: async ({ where, data }: { where: Where; data: Row }) => {
      const row = rows.find((candidate) => matches(candidate, where, relations));
      if (!row) throw Object.assign(new Error("Record not found"), { code: "P2025" });
      if (clashes({ ...row, ...data }, rows.filter((other) => other !== row))) throw uniqueViolation();
      applyData(row, data);
      return copy(row);
    },
    updateMany: async ({ where, data }: { where: Where; data: Row }) => {
      const hits = rows.filter((row) => matches(row, where, relations));
      hits.forEach((row) => applyData(row, data));
      return { count: hits.length };
    },
    deleteMany: async ({ where = {} }: { where?: Where } = {}) => ({
      count: remove(rows.filter((row) => matches(row, where, relations))),
    }),
  };
};

// Rows created in the same millisecond still sort newest-first, like Postgres timestamps would.
let clock = Date.now();
const nextDate = () => new Date(++clock);

export const createFakeDb = () => {
  tables.clear();
  const define = (name: string, options: TableOptions) => {
    const table = makeTable(options);
    tables.set(name, table);
    return table;
  };

  const user = define("user", {
    defaults: () => ({
      id: randomUUID(),
      passwordHash: null,
      name: null,
      googleId: null,
      emailVerifiedAt: null,
      sessionVersion: 0,
      currentClientId: null,
      aiDemoAcknowledgedAt: null,
      createdAt: nextDate(),
      updatedAt: new Date(),
    }),
    uniqueKeys: ["email", "googleId"],
    cascades: [["client", "ownerId"], ["passwordResetToken", "userId"], ["purchaseStaging", "ownerId"], ["shareLink", "createdById"], ["billFile", "ownerId"], ["billCorrection", "userId"]],
  });
  const passwordResetToken = define("passwordResetToken", {
    defaults: () => ({ id: randomUUID(), usedAt: null, createdAt: nextDate() }),
    uniqueKeys: ["tokenHash"],
  });
  const client = define("client", {
    defaults: () => ({ id: randomUUID(), purchaseMapping: null, createdAt: nextDate(), updatedAt: new Date() }),
    uniqueKeys: [["ownerId", "gstin"]],
    cascades: [["period", "clientId"]],
  });
  const period = define("period", {
    defaults: () => ({ id: randomUUID(), status: "draft", createdAt: nextDate(), updatedAt: new Date() }),
    uniqueKeys: [["clientId", "month"]],
    relations: { client: ["client", "clientId"] },
    cascades: [["sourceFile", "periodId"], ["gstr2bInvoice", "periodId"], ["purchaseBill", "periodId"], ["matchRun", "periodId"], ["matchResult", "periodId"], ["shareLink", "periodId"], ["billCorrection", "periodId"]],
  });
  const sourceFile = define("sourceFile", {
    defaults: () => ({
      id: randomUUID(),
      status: "saved",
      rowCount: 0,
      warningCount: 0,
      mapping: null,
      details: null,
      uploadedAt: nextDate(),
    }),
    relations: { period: ["period", "periodId"] },
    cascades: [["gstr2bInvoice", "sourceFileId"], ["purchaseBill", "sourceFileId"], ["purchaseStaging", "sourceFileId"], ["billReading", "sourceFileId"], ["billFile", "sourceFileId"]],
    nullifies: [["billCorrection", "sourceFileId"]],
  });
  const gstr2bInvoice = define("gstr2bInvoice", { defaults: () => ({ id: randomUUID() }) });
  const purchaseBill = define("purchaseBill", { defaults: () => ({ id: randomUUID(), createdAt: nextDate() }) });
  const purchaseStaging = define("purchaseStaging", {
    defaults: () => ({ id: randomUUID(), createdAt: nextDate() }),
    uniqueKeys: ["sourceFileId"],
  });

  const matchRun = define("matchRun", {
    defaults: () => ({
      id: randomUUID(),
      status: "queued",
      step: "queued",
      attempts: 0,
      stale: false,
      error: null,
      totals: null,
      counts: null,
      createdAt: nextDate(),
      startedAt: null,
      finishedAt: null,
    }),
    relations: { period: ["period", "periodId"] },
    cascades: [["matchResult", "runId"]],
  });
  const matchResult = define("matchResult", {
    defaults: () => ({ id: randomUUID(), counted: true, flags: [], flagCodes: [], supplierMessage: null }),
    relations: { run: ["matchRun", "runId"] },
  });
  const shareLink = define("shareLink", {
    defaults: () => ({ id: randomUUID(), revokedAt: null, lastViewedAt: null, viewCount: 0, createdAt: nextDate() }),
    uniqueKeys: ["tokenHash"],
    relations: { period: ["period", "periodId"] },
  });

  // Module 6: AI bill reading
  const billReading = define("billReading", {
    defaults: () => ({ fields: null, autoChecked: false, confirmedAt: null, attempts: 0, error: null, readAt: null }),
    uniqueKeys: ["sourceFileId"],
  });
  const billFile = define("billFile", { defaults: () => ({ pages: 1 }), uniqueKeys: ["sourceFileId"] });
  const billCorrection = define("billCorrection", { defaults: () => ({ id: randomUUID(), at: nextDate() }) });

  const all = [user, passwordResetToken, client, period, sourceFile, gstr2bInvoice, purchaseBill, purchaseStaging, matchRun, matchResult, shareLink, billReading, billFile, billCorrection];
  const reset = () => all.forEach((table) => (table.rows.length = 0));

  const fake = {
    user,
    passwordResetToken,
    client,
    period,
    sourceFile,
    gstr2bInvoice,
    purchaseBill,
    purchaseStaging,
    matchRun,
    matchResult,
    shareLink,
    billReading,
    billFile,
    billCorrection,
    reset,
    // tests run one request at a time, so a transaction is just the callback
    $transaction: async <T>(work: (tx: typeof fake) => Promise<T>) => work(fake),
    // only used for row locks (SELECT ... FOR UPDATE), which need nothing here
    $queryRaw: async () => [],
  };
  return fake;
};

export type FakeDb = ReturnType<typeof createFakeDb>;
