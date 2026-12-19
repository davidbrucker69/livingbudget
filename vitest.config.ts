import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Database tests need a Postgres server (TEST_DATABASE_URL). Without one they are left out
// locally; CI always sets it.
const withDb = !!process.env.TEST_DATABASE_URL;

export default defineConfig({
  esbuild: { jsx: "automatic" },
  resolve: {
    alias: { "@": fileURLToPath(new URL("./apps/web", import.meta.url)) },
  },
  test: {
    exclude: ["**/node_modules/**", "**/dist/**", ...(withDb ? [] : ["packages/db/**", "packages/core/test/**", "packages/mcp/test/**"])],
    testTimeout: 20_000,
  },
});
