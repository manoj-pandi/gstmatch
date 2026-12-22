// An error that knows which HTTP status to send. Routes throw it, and the error
// handler turns it into { error: message } with that status.
//   throw new HttpError(404, "Client not found");
export class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "HttpError";
  }
}
