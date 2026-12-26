import type { Sql, Tx } from "@livingbudget/db";
import type { Caller } from "./access.js";
import { postalCodeOf } from "./auth.js";
import { audit } from "./audit.js";
import { badInput, forbidden } from "./errors.js";

/** Products a visitor can ask to hear about before they are built. */
export const SIGNUP_INTERESTS = ["plugin", "licensing"] as const;
export type SignupInterest = (typeof SIGNUP_INTERESTS)[number];

export function interestOf(v: string | null | undefined): SignupInterest | null {
  const k = (v ?? "").trim().toLowerCase();
  return (SIGNUP_INTERESTS as readonly string[]).includes(k) ? (k as SignupInterest) : null;
}

/** Keep that a login asked about the plugin or licensing. Anything else is ignored. */
export async function recordSignupInterest(sql: Sql, userId: string, interest: string | null | undefined): Promise<void> {
  const k = interestOf(interest);
  if (!k) return;
  await sql`SELECT lb_signup_interest(${userId}, ${k})`;
}

/** Whether this budget's figures may go into anonymous totals. No row means on, as at sign up. */
export async function dataSharing(tx: Tx): Promise<{ anonymousAggregates: boolean; updatedAt: Date | null }> {
  const [r] = await tx`SELECT anonymous_aggregates, updated_at FROM data_sharing`;
  return { anonymousAggregates: r ? (r.anonymous_aggregates as boolean) : true, updatedAt: (r?.updated_at as Date | undefined) ?? null };
}

export const canChangeDataSharing = (c: Caller) => c.role === "owner" || c.role === "co_owner";

/** Owners and co-owners can rename the household or business. Each change is in the audit log. */
export async function renameTenant(tx: Tx, c: Caller, raw: string): Promise<void> {
  if (!canChangeDataSharing(c)) throw forbidden("Only an owner or co-owner can change this.");
  const next = raw.trim();
  if (!next) throw badInput("Enter a name.");
  if (next.length > 120) throw badInput("Use a name of 120 characters or fewer.");
  const [r] = await tx`SELECT name FROM tenants WHERE id = ${c.tenantId}`;
  const before = r!.name as string;
  if (before === next) return;
  await tx`UPDATE tenants SET name = ${next} WHERE id = ${c.tenantId}`;
  await audit(tx, c, "settings.name", { type: "tenant", id: c.tenantId }, { name: before }, { name: next });
}

/** The tenant ZIP or postal code, or null when none is saved. */
export async function tenantPostalCode(tx: Tx): Promise<string | null> {
  const [r] = await tx`SELECT postal_code FROM tenants`;
  const value = (r?.postal_code as string | null | undefined) ?? null;
  return value && value.trim() ? value : null;
}

/** Owners and co-owners can save an optional ZIP or postal code. Each change is in the audit log. */
export async function setPostalCode(tx: Tx, c: Caller, raw: string | null | undefined): Promise<void> {
  if (!canChangeDataSharing(c)) throw forbidden("Only an owner or co-owner can change this.");
  const next = postalCodeOf(raw);
  const before = await tenantPostalCode(tx);
  if (before === next) return;
  await tx`UPDATE tenants SET postal_code = ${next}`;
  await audit(tx, c, "settings.postal_code", { type: "tenant", id: c.tenantId }, { postalCode: before }, { postalCode: next });
}

/** The owner's switch for anonymous totals. Each change is in the audit log. */
export async function setDataSharing(tx: Tx, c: Caller, on: boolean): Promise<void> {
  if (!canChangeDataSharing(c)) throw forbidden("Only an owner or co-owner can change this.");
  const before = await dataSharing(tx);
  if (before.anonymousAggregates === on) return;
  await tx`INSERT INTO data_sharing (tenant_id, anonymous_aggregates, changed_by, updated_at)
    VALUES (${c.tenantId}, ${on}, ${c.userId}, now())
    ON CONFLICT (tenant_id) DO UPDATE SET anonymous_aggregates = EXCLUDED.anonymous_aggregates,
      changed_by = EXCLUDED.changed_by, updated_at = now()`;
  await audit(tx, c, "settings.data_sharing", { type: "tenant", id: c.tenantId }, { anonymousAggregates: before.anonymousAggregates }, { anonymousAggregates: on });
}
