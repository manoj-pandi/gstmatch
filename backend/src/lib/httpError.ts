// An error that knows which HTTP status to send. Routes throw it, and the error
// handler turns it into { error: message } with that status.
//   throw new HttpError(404, "Client not found");
// `details` adds facts the page can act on (e.g. which GSTIN a file is for):
//   { error: message, details: { ... } }
// Only put things in it that the logged-in user is allowed to see.
export class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "HttpError";
  }
}
