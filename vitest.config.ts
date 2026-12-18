import { defineConfig } from "vitest/config";

// Database tests need a Postgres server (TEST_DATABASE_URL). Without one they are left out
// locally; CI always sets it.
const withDb = !!process.env.TEST_DATABASE_URL;

export default defineConfig({
  test: {
    exclude: ["**/node_modules/**", "**/dist/**", ...(withDb ? [] : ["packages/db/**", "packages/core/test/**", "packages/mcp/test/**"])],
    testTimeout: 20_000,
  },
});
