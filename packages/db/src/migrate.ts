import { readdirSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import type { Sql } from "postgres";

export const MIGRATIONS_DIR = new URL("../migrations/", import.meta.url).pathname;

/**
 * Apply every migration not yet applied, in order, each in its own transaction. Run as the
 * database owner (a role with BYPASSRLS, since every table forces row level security). A
 * migration that already ran is checked against its recorded hash: an edited migration that
 * shipped stops the run.
 */
export async function migrate(sql: Sql, dir = MIGRATIONS_DIR): Promise<string[]> {
  await sql`CREATE TABLE IF NOT EXISTS schema_migrations (
    name text PRIMARY KEY, sha256 text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())`;
  const done = new Map((await sql<{ name: string; sha256: string }[]>`SELECT name, sha256 FROM schema_migrations`).map((r) => [r.name, r.sha256]));
  const files = readdirSync(dir).filter((f) => /^\d{4}_[a-z0-9_]+\.sql$/.test(f)).sort();
  const applied: string[] = [];
  for (const f of files) {
    const body = readFileSync(join(dir, f), "utf8");
    const hash = createHash("sha256").update(body).digest("hex");
    const prior = done.get(f);
    if (prior) {
      if (prior !== hash) throw new Error(`Migration ${f} changed after it was applied`);
      continue;
    }
    await sql.begin(async (tx) => {
      await tx.unsafe(body);
      await tx`INSERT INTO schema_migrations (name, sha256) VALUES (${f}, ${hash})`;
    });
    applied.push(f);
  }
  return applied;
}
