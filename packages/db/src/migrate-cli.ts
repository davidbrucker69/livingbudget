import postgres from "postgres";
import { migrate } from "./migrate.ts";

const url = process.env.DATABASE_OWNER_URL;
if (!url) {
  console.error("Set DATABASE_OWNER_URL to the owner connection.");
  process.exit(1);
}
const sql = postgres(url, { max: 1, onnotice: () => {} });
const applied = await migrate(sql);
console.log(applied.length ? `Applied: ${applied.join(", ")}` : "Up to date.");
await sql.end();
