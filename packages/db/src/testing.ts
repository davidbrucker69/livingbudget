import postgres, { type Sql } from "postgres";
import { randomBytes } from "node:crypto";
import { migrate } from "./migrate.js";

/**
 * A throwaway database for one test file: created, migrated as the owner, and opened a
 * second time as an app login that is a member of lb_app (so RLS applies). Needs
 * TEST_DATABASE_URL pointing at a server where that user may create databases and roles.
 */
export interface TestDb {
  owner: Sql;
  app: Sql;
  close(): Promise<void>;
}

const BASE = process.env.TEST_DATABASE_URL ?? "postgres://postgres@localhost:5432/postgres";

export async function testDatabase(): Promise<TestDb> {
  const name = `lb_test_${randomBytes(6).toString("hex")}`;
  const admin = postgres(BASE, { max: 1, onnotice: () => {} });
  await admin.unsafe(`CREATE DATABASE ${name}`);
  // Roles are cluster wide: make lb_app once, under a lock, so test files migrating side by
  // side do not race to create it.
  await admin.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(424242)`;
    await tx.unsafe(`DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'lb_app') THEN CREATE ROLE lb_app NOLOGIN; END IF; END $$`);
  });
  const url = new URL(BASE);
  url.pathname = `/${name}`;
  const owner = postgres(url.toString(), { max: 2, onnotice: () => {}, types: { bigint: postgres.BigInt } });
  await migrate(owner);
  const appUser = `lb_app_${name.slice(-12)}`;
  const password = randomBytes(12).toString("hex");
  await owner.unsafe(`CREATE ROLE ${appUser} LOGIN PASSWORD '${password}' IN ROLE lb_app`);
  await owner.unsafe(`GRANT CONNECT ON DATABASE ${name} TO ${appUser}`);
  const appUrl = new URL(url.toString());
  appUrl.username = appUser;
  appUrl.password = password;
  const app = postgres(appUrl.toString(), { max: 4, onnotice: () => {}, types: { bigint: postgres.BigInt } });
  return {
    owner,
    app,
    async close() {
      await app.end();
      await owner.end();
      await admin.unsafe(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
      await admin.unsafe(`DROP ROLE IF EXISTS ${appUser}`);
      await admin.end();
    },
  };
}
