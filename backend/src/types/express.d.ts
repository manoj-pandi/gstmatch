import type { PublicUser } from "../modules/auth/schema.js";

// Adds our own fields to Express's Request type.
declare global {
  namespace Express {
    interface Request {
      // set by middleware/requestId.ts; also sent back as the X-Request-Id header
      id: string;
      // set by middleware/requireAuth.ts on routes that need a login
      user?: PublicUser;
    }
  }
}

export {};
