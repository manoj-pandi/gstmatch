import { z } from "zod";
import { db } from "../../db.js";
import type { Client } from "../../generated/prisma/client.js";
import { checkGstin, GST_STATES, normaliseGstin } from "../../lib/gstin.js";
import { HttpError } from "../../lib/httpError.js";
import type { PublicUser } from "../auth/schema.js";
import {
  type ClientStatus,
  type CreateClientInput,
  MAX_CLIENTS_PER_ACCOUNTANT,
  type PublicClient,
  type UpdateClientInput,
} from "./schema.js";

// Another user's client answers exactly like a client that doesn't exist, so
// nobody can find out which ids are real by trying them.
const notFound = () => new HttpError(404, "Client not found.");
const duplicateGstin = () => new HttpError(409, "You've already added this GSTIN.");

const isUuid = (id: string) => z.uuid().safeParse(id).success;
const isUniqueViolation = (error: unknown) => (error as { code?: string } | null)?.code === "P2002";

export const toPublicClient = (client: Client, status: ClientStatus = "Not started"): PublicClient => ({
  id: client.id,
  name: client.name,
  gstin: client.gstin,
  stateCode: client.stateCode,
  stateName: GST_STATES[client.stateCode] ?? client.stateCode,
  pan: client.pan,
  status,
  createdAt: client.createdAt.toISOString(),
});

// State code and PAN come from the GSTIN itself. The schema has already
// checked it, so a failure here would be a bug.
const gstinParts = (gstin: string) => {
  const result = checkGstin(gstin);
  if (!result.ok) throw new HttpError(400, result.message);
  return { gstin: result.gstin, stateCode: result.stateCode, pan: result.pan };
};

// Newest first. q matches part of the name (any case) or part of the GSTIN.
export const listClients = async (ownerId: string, q?: string) => {
  const gstinPart = q ? normaliseGstin(q) : "";
  return db.client.findMany({
    where: {
      ownerId,
      ...(q && {
        OR: [
          { name: { contains: q, mode: "insensitive" as const } },
          ...(gstinPart ? [{ gstin: { contains: gstinPart } }] : []),
        ],
      }),
    },
    orderBy: { createdAt: "desc" },
    take: MAX_CLIENTS_PER_ACCOUNTANT,
  });
};

// Each client's status comes from the month worked on most recently.
// Two queries for the whole list, not one per client.
export const clientStatuses = async (clientIds: string[]) => {
  const statuses = new Map<string, ClientStatus>();
  if (clientIds.length === 0) return statuses;
  const periods = await db.period.findMany({ where: { clientId: { in: clientIds } }, orderBy: { updatedAt: "desc" } });
  const latest = new Map<string, (typeof periods)[number]>();
  for (const period of periods) if (!latest.has(period.clientId)) latest.set(period.clientId, period);

  const drafts = [...latest.values()].filter((period) => period.status === "draft").map((period) => period.id);
  const withFiles = new Set(
    drafts.length ? (await db.sourceFile.findMany({ where: { periodId: { in: drafts } } })).map((file) => file.periodId) : [],
  );
  for (const [clientId, period] of latest) {
    const status: ClientStatus =
      period.status === "matching"
        ? "Matching"
        : period.status === "done"
          ? "Report ready"
          : period.status === "failed"
            ? "Failed"
            : period.status === "ready" || withFiles.has(period.id)
              ? "Files uploaded"
              : "Not started";
    statuses.set(clientId, status);
  }
  return statuses;
};

export const statusOf = async (clientId: string) => (await clientStatuses([clientId])).get(clientId) ?? "Not started";

// The only way to load one client: always filtered by its owner.
export const findOwnClient = async (ownerId: string, id: string) => {
  // a malformed id can't match anything; Postgres would reject it as a UUID
  if (!isUuid(id)) throw notFound();
  const client = await db.client.findFirst({ where: { id, ownerId } });
  if (!client) throw notFound();
  return client;
};

export const createClient = async (user: PublicUser, input: CreateClientInput) => {
  const parts = gstinParts(input.gstin);
  try {
    return await db.$transaction(
      async (tx) => {
        // Lock this user's row, so two "Add" clicks at the same moment can't
        // both pass the limit checks below.
        await tx.$queryRaw`SELECT id FROM users WHERE id = ${user.id}::uuid FOR UPDATE`;

        const count = await tx.client.count({ where: { ownerId: user.id } });
        if (user.role === "owner" && count >= 1) throw new HttpError(409, "Your account already has a business.");
        if (count >= MAX_CLIENTS_PER_ACCOUNTANT) {
          throw new HttpError(409, `You've reached the limit of ${MAX_CLIENTS_PER_ACCOUNTANT} clients.`);
        }
        const existing = await tx.client.findUnique({ where: { ownerId_gstin: { ownerId: user.id, gstin: parts.gstin } } });
        if (existing) throw duplicateGstin();

        const client = await tx.client.create({ data: { ownerId: user.id, name: input.name, ...parts } });
        // the first client becomes the picked one, so the switcher has something to show
        await tx.user.updateMany({ where: { id: user.id, currentClientId: null }, data: { currentClientId: client.id } });
        return client;
      },
      // a slow network shouldn't turn a normal add into a timeout
      { maxWait: 10_000, timeout: 15_000 },
    );
  } catch (error) {
    if (isUniqueViolation(error)) throw duplicateGstin();
    throw error;
  }
};

export const updateClient = async (ownerId: string, id: string, input: UpdateClientInput) => {
  const client = await findOwnClient(ownerId, id);
  const parts = input.gstin && input.gstin !== client.gstin ? gstinParts(input.gstin) : {};
  try {
    return await db.client.update({
      where: { id: client.id },
      data: { ...(input.name !== undefined && { name: input.name }), ...parts },
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw duplicateGstin();
    throw error;
  }
};

// Remembers the client picked in the switcher, for every device.
export const setCurrentClient = async (userId: string, clientId: string) => {
  const client = await findOwnClient(userId, clientId);
  await db.user.update({ where: { id: userId }, data: { currentClientId: client.id } });
  return client;
};
