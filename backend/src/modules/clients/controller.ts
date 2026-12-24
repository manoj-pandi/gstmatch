import type { Request, RequestHandler } from "express";
import { HttpError } from "../../lib/httpError.js";
import { parseBody } from "../../lib/validate.js";
import type { PublicUser } from "../auth/schema.js";
import { createClientSchema, currentClientSchema, listQuerySchema, updateClientSchema } from "./schema.js";
import {
  clientStatuses,
  createClient,
  findOwnClient,
  listClients,
  setCurrentClient,
  statusOf,
  toPublicClient,
  updateClient,
} from "./service.js";

// requireAuth runs first on every route here, so the user is always set
const userOf = (req: Request): PublicUser => {
  if (!req.user) throw new HttpError(401, "Please log in to continue.");
  return req.user;
};

const idOf = (req: Request) => String(req.params.id);

export const listClientsHandler: RequestHandler = async (req, res) => {
  const { q } = listQuerySchema.parse(req.query);
  const clients = await listClients(userOf(req).id, q || undefined);
  const statuses = await clientStatuses(clients.map((client) => client.id));
  res.json({ clients: clients.map((client) => toPublicClient(client, statuses.get(client.id))) });
};

export const createClientHandler: RequestHandler = async (req, res) => {
  const client = await createClient(userOf(req), parseBody(createClientSchema, req.body));
  res.status(201).json({ client: toPublicClient(client) });
};

export const getClientHandler: RequestHandler = async (req, res) => {
  const client = await findOwnClient(userOf(req).id, idOf(req));
  res.json({ client: toPublicClient(client, await statusOf(client.id)) });
};

export const updateClientHandler: RequestHandler = async (req, res) => {
  const client = await updateClient(userOf(req).id, idOf(req), parseBody(updateClientSchema, req.body));
  res.json({ client: toPublicClient(client, await statusOf(client.id)) });
};

export const setCurrentClientHandler: RequestHandler = async (req, res) => {
  const { clientId } = parseBody(currentClientSchema, req.body);
  const client = await setCurrentClient(userOf(req).id, clientId);
  res.json({ client: toPublicClient(client, await statusOf(client.id)) });
};
