import { isDbUp } from "../../db.js";
import { version } from "../../lib/version.js";

export type Health = { ok: true; db: "up" | "down"; version: string };

// ok means "the API process is running". A down database is reported but does
// not make the check fail: Render would keep restarting a healthy server while
// the real problem (for example a paused Supabase project) is elsewhere.
export const getHealth = async (): Promise<Health> => ({
  ok: true,
  db: (await isDbUp()) ? "up" : "down",
  version,
});
