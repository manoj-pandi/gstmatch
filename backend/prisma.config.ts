import { existsSync } from "node:fs";
import { defineConfig } from "prisma/config";

// Prisma 7 no longer reads .env by itself. Locally we load it here; on Render
// the variables are set in the dashboard, so there is no file to load.
if (existsSync(".env")) process.loadEnvFile(".env");

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: {
    // Migrations need a session connection (DIRECT_URL), not the transaction
    // pooler the app uses. Read straight from process.env instead of Prisma's
    // env() helper, which throws when the variable is missing and would break
    // `prisma generate` and the build on a machine without a .env.
    url: process.env.DIRECT_URL,
  },
});
