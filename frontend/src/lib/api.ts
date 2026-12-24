// One small helper for every call to our Express API.
//
// The browser always calls "/api/...". next.config.ts forwards those requests
// to the backend (http://localhost:4000 when coding locally). Because the
// browser thinks it is talking to the same site, the login cookie just works.

// `details` holds the extra facts some errors carry (e.g. which GSTIN a file is for).
export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public details?: Record<string, unknown>,
  ) {
    super(message);
  }
}

// The { details } of an error reply, if it has an object there.
export const detailsOf = (data: unknown): Record<string, unknown> | undefined => {
  const details = (data as { details?: unknown } | null)?.details;
  return details && typeof details === "object" ? (details as Record<string, unknown>) : undefined;
};

type ApiOptions = {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  // give up after this long (status 0, like a network failure), so a request
  // stuck on a slow connection can't hold up whoever is waiting for it
  timeoutMs?: number;
};

const TIMEOUT_MESSAGE = "The server is taking too long to answer. Trying again…";

export async function api<T = unknown>(path: string, { method = "GET", body, timeoutMs }: ApiOptions = {}): Promise<T> {
  const signal = timeoutMs ? AbortSignal.timeout(timeoutMs) : undefined;
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      credentials: "include", // send and receive the login cookie
      signal,
    });
  } catch {
    if (signal?.aborted) throw new ApiError(TIMEOUT_MESSAGE, 0);
    // fetch only throws when the network itself failed
    throw new ApiError("Can’t reach GSTMatch right now. Check your connection and try again.", 0);
  }

  // the backend answers errors as { "error": "message for the user" }
  // (the time limit covers reading the body too)
  const data = await response.json().catch(() => null);
  if (signal?.aborted) throw new ApiError(TIMEOUT_MESSAGE, 0);
  if (!response.ok) {
    // A proxy timeout or a sleeping server can answer 5xx without our JSON;
    // that means "try again", not a problem with what the user typed.
    const fallback =
      response.status >= 500 ? "Can’t reach the server right now. Please try again." : "Something went wrong. Please try again.";
    const message = typeof data?.error === "string" ? data.error : fallback;
    throw new ApiError(message, response.status, detailsOf(data));
  }
  return data as T;
}
