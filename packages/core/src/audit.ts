import type { Tx } from "@livingbudget/db";
import type { Caller } from "./access.js";

const jsonable = (v: unknown): unknown => JSON.parse(JSON.stringify(v, (_k, x) => (typeof x === "bigint" ? x.toString() : x)));

/** One append-only audit row for a decision, a version, a lock change or a setting change. */
export async function audit(
  tx: Tx,
  c: Pick<Caller, "tenantId" | "userId" | "process">,
  action: string,
  target: { type: string; id: string | null },
  before: unknown = null,
  after: unknown = null,
): Promise<void> {
  await tx`INSERT INTO audit_log (tenant_id, actor_user_id, actor_process, action, target_type, target_id, before, after)
    VALUES (${c.tenantId}, ${c.userId}, ${c.userId ? null : (c.process ?? "system")}, ${action}, ${target.type}, ${target.id},
      ${before === null ? null : tx.json(jsonable(before) as never)}, ${after === null ? null : tx.json(jsonable(after) as never)})`;
}

/**
 * Product usage (what was used, never money data). Only these property names are kept, and
 * only short words or small whole numbers, so amounts, payees and free text cannot slip in.
 */
const ALLOWED_PROPS = new Set(["mode", "format", "kind", "count", "outcome", "plan", "source", "feature"]);

export async function track(tx: Tx, c: Pick<Caller, "tenantId" | "userId">, event: string, props: Record<string, string | number> = {}): Promise<void> {
  const kept: Record<string, string | number> = {};
  for (const [k, v] of Object.entries(props)) {
    if (!ALLOWED_PROPS.has(k)) continue;
    if (typeof v === "number" && Number.isInteger(v) && Math.abs(v) <= 100_000) kept[k] = v;
    else if (typeof v === "string" && /^[a-z_]{1,30}$/.test(v)) kept[k] = v;
  }
  await tx`INSERT INTO usage_events (tenant_id, user_id, event, props) VALUES (${c.tenantId}, ${c.userId}, ${event}, ${tx.json(kept)})`;
}
