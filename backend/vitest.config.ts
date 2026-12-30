import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    // Fake but valid settings so src/config/env.ts passes at import time.
    // Nothing connects to these: tests mock the database (see tests/health.test.ts).
    env: {
      NODE_ENV: "test",
      DATABASE_URL: "postgresql://test:test@localhost:5432/test",
      DIRECT_URL: "postgresql://test:test@localhost:5432/test",
      CLIENT_ORIGIN: "http://localhost:3000",
      JWT_SECRET: "test-secret-that-is-at-least-32-characters-long",
      // Google and email stay off unless a test mocks them
      GOOGLE_CLIENT_ID: "",
      GOOGLE_CLIENT_SECRET: "",
      RESEND_API_KEY: "",
      EMAIL_FROM: "",
      // AI reading is off; bill tests switch it on and mock Gemini
      AI_READING_ENABLED: "false",
      GEMINI_API_KEY: "",
    },
  },
});
