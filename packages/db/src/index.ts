// Migrations run from the CLI and tests only (@livingbudget/db/migrate), so the app never bundles them.
export * from "./tenant.js";
export { default as postgres } from "postgres";
export type { Sql } from "postgres";
