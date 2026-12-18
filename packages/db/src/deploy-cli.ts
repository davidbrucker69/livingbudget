import postgres from "postgres";
import { migrate } from "./migrate.ts";

// Runs before each deploy: apply migrations as the owner, then make sure the app's own login
// exists in the lb_app role with the password from LB_APP_PASSWORD. The app connects as that
// login, so row level security always applies to it. Prints no secret.

export const APP_LOGIN = "lb_web";

const ownerUrl = process.env.DATABASE_OWNER_URL;
const appPassword = process.env.LB_APP_PASSWORD ?? "";
if (!ownerUrl) {
  console.error("Set DATABASE_OWNER_URL to the owner connection.");
  process.exit(1);
}
if (appPassword.length < 24) {
  console.error("Set LB_APP_PASSWORD to a random string of 24 characters or more.");
  process.exit(1);
}
const sql = postgres(ownerUrl, { max: 1, onnotice: () => {} });
const applied = await migrate(sql);
console.log(applied.length ? `Applied: ${applied.join(", ")}` : "Migrations up to date.");
const [exists] = await sql`SELECT 1 AS x FROM pg_roles WHERE rolname = ${APP_LOGIN}`;
// Role names and passwords cannot be bound parameters; the name is fixed and the password is quoted by the server.
const [{ q }] = (await sql`SELECT quote_literal(${appPassword}) AS q`) as unknown as [{ q: string }];
if (exists) await sql.unsafe(`ALTER ROLE ${APP_LOGIN} WITH LOGIN PASSWORD ${q}`);
else await sql.unsafe(`CREATE ROLE ${APP_LOGIN} WITH LOGIN PASSWORD ${q} IN ROLE lb_app`);
await sql.unsafe(`GRANT lb_app TO ${APP_LOGIN}`);
console.log(`App login ${APP_LOGIN} ready.`);
await sql.end();
