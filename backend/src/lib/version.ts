import { readFileSync } from "node:fs";

// The API version from package.json, shown by /api/health so we can tell which
// build is live. The path works from both src/ (tsx) and dist/ (node).
const packageJson = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")) as {
  version: string;
};

export const version = packageJson.version;
