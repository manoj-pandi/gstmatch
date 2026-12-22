import { describe, expect, it } from "vitest";
import { parseEnv } from "../src/config/env.js";

const valid = {
  DATABASE_URL: "postgresql://user:secret-pass@pooler.example.com:6543/postgres",
  DIRECT_URL: "postgresql://user:secret-pass@pooler.example.com:5432/postgres",
  CLIENT_ORIGIN: "http://localhost:3000",
  JWT_SECRET: "a-long-random-secret-of-at-least-32-chars",
};

describe("parseEnv", () => {
  it("requires a long JWT_SECRET", () => {
    expect(() => parseEnv({ ...valid, JWT_SECRET: undefined })).toThrow(/JWT_SECRET is missing/);
    expect(() => parseEnv({ ...valid, JWT_SECRET: "short" })).toThrow(/JWT_SECRET must be at least 32/);
  });

  it("treats empty optional settings as not set, and drops a trailing slash", () => {
    const env = parseEnv({ ...valid, GOOGLE_CLIENT_ID: "  ", RESEND_API_KEY: "", CLIENT_ORIGIN: "https://gstmatch.vercel.app/" });

    expect(env.GOOGLE_CLIENT_ID).toBeUndefined();
    expect(env.RESEND_API_KEY).toBeUndefined();
    expect(env.CLIENT_ORIGIN).toBe("https://gstmatch.vercel.app");
  });

  it("accepts valid settings and fills in defaults", () => {
    const env = parseEnv(valid);

    expect(env.NODE_ENV).toBe("development");
    expect(env.PORT).toBe(4000);
    expect(env.DATABASE_URL).toBe(valid.DATABASE_URL);
  });

  it("turns PORT into a number", () => {
    expect(parseEnv({ ...valid, PORT: "8080" }).PORT).toBe(8080);
  });

  it("lists every missing variable by name", () => {
    expect(() => parseEnv({})).toThrow(/DATABASE_URL is missing[\s\S]*DIRECT_URL is missing[\s\S]*CLIENT_ORIGIN/);
  });

  it("rejects values in the wrong format", () => {
    expect(() => parseEnv({ ...valid, DATABASE_URL: "mysql://x" })).toThrow(/DATABASE_URL must be a Postgres/);
    expect(() => parseEnv({ ...valid, CLIENT_ORIGIN: "localhost" })).toThrow(/CLIENT_ORIGIN must be a full URL/);
    expect(() => parseEnv({ ...valid, NODE_ENV: "staging" })).toThrow(/NODE_ENV/);
    expect(() => parseEnv({ ...valid, PORT: "abc" })).toThrow(/PORT/);
  });

  it("never puts a value (which may be a secret) in the error", () => {
    try {
      parseEnv({ ...valid, CLIENT_ORIGIN: "not-a-url" });
    } catch (error) {
      expect(String(error)).not.toContain("secret-pass");
      expect(String(error)).not.toContain("not-a-url");
    }
    expect.assertions(2);
  });
});
