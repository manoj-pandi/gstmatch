import { z } from "zod";

// Every setting the API needs, checked once at startup. A missing or wrong value
// stops the server right away with a clear list, instead of failing later on the
// first request that happens to use it.

const missing = { error: "is missing" };

const postgresUrl = z
  .string(missing)
  .regex(/^postgres(ql)?:\/\//, "must be a Postgres connection string (postgresql://...)");

// An empty value (GOOGLE_CLIENT_ID= in .env) counts as "not set".
const optionalText = z
  .string()
  .optional()
  .transform((value) => value?.trim() || undefined);

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4000),
  // Supabase transaction pooler (port 6543): used by the app for queries
  DATABASE_URL: postgresUrl,
  // Supabase session pooler (port 5432): used by migrations, and by pg-boss later
  DIRECT_URL: postgresUrl,
  // The website's address (http://localhost:3000 locally, the Vercel URL in
  // production). Used later for links in emails and share links.
  // A trailing slash is dropped so links never get a double "//".
  CLIENT_ORIGIN: z
    .url({ error: "must be a full URL, like http://localhost:3000" })
    .transform((url) => url.replace(/\/+$/, "")),

  // Signs the login cookie. Long and random, so nobody can forge a login.
  JWT_SECRET: z.string(missing).min(32, "must be at least 32 characters (use a long random string)"),

  // Optional: without these the "Continue with Google" button says Google login isn't set up yet.
  GOOGLE_CLIENT_ID: optionalText,
  GOOGLE_CLIENT_SECRET: optionalText,

  // Optional: without these, password-reset emails are printed to the log
  // while developing (and skipped with a warning in production).
  RESEND_API_KEY: optionalText,
  EMAIL_FROM: optionalText,

  // AI bill reading (Module 6), DEMO ONLY: Gemini's free tier may use what we
  // send to improve Google's products, so it stays off unless switched on,
  // and then only for sample bills. Needs GEMINI_API_KEY as well.
  AI_READING_ENABLED: z
    .string()
    .optional()
    .transform((value) => ["true", "1", "yes", "on"].includes((value ?? "").trim().toLowerCase())),
  GEMINI_API_KEY: optionalText,
  // a free-tier model that reads PDFs and images; any newer one can be set here
  GEMINI_MODEL: optionalText.transform((value) => value ?? "gemini-3.5-flash-lite"),
});

export type Env = z.infer<typeof envSchema>;

// AI reading is on only when switched on AND a key is set.
export const aiReadingOn = (settings: Pick<Env, "AI_READING_ENABLED" | "GEMINI_API_KEY">) =>
  settings.AI_READING_ENABLED && Boolean(settings.GEMINI_API_KEY);

// Pure function so tests can check it with any input.
// Only names are reported, never values: values may be secrets.
export const parseEnv = (source: Record<string, string | undefined>): Env => {
  const result = envSchema.safeParse(source);
  if (result.success) return result.data;

  const problems = result.error.issues.map((issue) => `  - ${issue.path.join(".")} ${issue.message}`);
  throw new Error(
    ["Invalid environment variables:", ...problems, "Copy .env.example to .env and fill it in."].join("\n"),
  );
};

const loadEnv = (): Env => {
  try {
    return parseEnv(process.env);
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
};

export const env = loadEnv();
