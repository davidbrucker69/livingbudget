import { asUser, withTenant, type Sql, type Tx } from "@livingbudget/db";
import { PlaidError, simpleMail, unseal, type Mailer, type Stripe } from "@livingbudget/connectors";
import type { Caller } from "./access.js";
import { verifyPassword } from "./auth.js";
import type { BankDeps } from "./bank.js";
import { badInput, forbidden, LbError } from "./errors.js";

// Spec (privacy): users can export and delete their data. Exports are JSON with every row the
// budget holds, minus secrets (tokens, hashes, sealed bank tokens). Closing a budget cancels
// its billing at Stripe, removes its bank links at Plaid, then removes every row. Deleting a
// login closes the budgets it owns, leaves the rest, and scrubs the login.

const TOKEN_PURPOSE = "plaid_access_token";

// Never in an export: sign in material and keys. A secret column is dropped by its name.
const SKIP_TABLES = new Set(["sessions", "oauth_codes", "assistant_tokens", "plugin_site_keys", "billing_events"]);
const SECRET_COLUMN = /(^|_)(token|hash|secret|sealed|cursor|challenge)(_|$)/;

export const canExportTenant = (c: Caller) => (c.role === "owner" || c.role === "co_owner") && !!c.userId && !c.assistant && !c.site;

const plain = (v: unknown): unknown =>
  typeof v === "bigint" ? v.toString() : v instanceof Date ? v.toISOString() : Buffer.isBuffer(v) ? undefined : v;

/** Every row of the caller's budget as JSON-ready data. Owners and co-owners only. */
export async function exportTenantData(tx: Tx, c: Caller, now = new Date()): Promise<Record<string, unknown>> {
  if (!canExportTenant(c)) throw forbidden("Only an owner or co-owner can download all of this budget's data.");
  const tables = await tx`SELECT cl.relname::text AS t,
      array_agg(a.attname::text ORDER BY a.attnum) AS cols
    FROM pg_class cl JOIN pg_attribute a ON a.attrelid = cl.oid AND a.attnum > 0 AND NOT a.attisdropped
    WHERE cl.relnamespace = 'public'::regnamespace AND cl.relkind = 'r'
      AND EXISTS (SELECT 1 FROM pg_attribute k WHERE k.attrelid = cl.oid AND k.attname = 'tenant_id' AND NOT k.attisdropped)
      AND has_table_privilege(cl.oid, 'SELECT')
    GROUP BY cl.relname ORDER BY cl.relname`;
  const out: Record<string, unknown[]> = {};
  for (const r of tables) {
    const t = r.t as string;
    if (SKIP_TABLES.has(t)) continue;
    const cols = (r.cols as string[]).filter((col) => !SECRET_COLUMN.test(col));
    const rows = await tx.unsafe(`SELECT ${cols.map((col) => `"${col}"`).join(", ")} FROM "${t}" WHERE tenant_id = $1`, [c.tenantId]);
    if (!rows.length) continue;
    out[t] = rows.map((row) => Object.fromEntries(Object.entries(row).map(([k, v]) => [k, plain(v)])));
  }
  const [tenant] = await tx`SELECT id, mode, name, timezone, postal_code, created_at FROM tenants`;
  return {
    format: "living-budget-export",
    version: 1,
    exported_at: now.toISOString(),
    note: "Every record this budget holds in Living Budget. Amounts are in cents. Sign in keys and bank access tokens are left out.",
    tenant: tenant ? Object.fromEntries(Object.entries(tenant).map(([k, v]) => [k, plain(v)])) : null,
    tables: out,
  };
}

/** The login's own record and which budgets it is in. */
export async function exportMyAccount(sql: Sql, userId: string, now = new Date()): Promise<Record<string, unknown>> {
  return asUser(sql, userId, async (tx) => {
    const [u] = await tx`SELECT id, email::text AS email, name, email_confirmed_at, created_at FROM users WHERE id = ${userId}`;
    const memberships = await tx`SELECT tenant_id, role, active, created_at FROM user_tenant_memberships WHERE user_id = ${userId} ORDER BY created_at`;
    return {
      format: "living-budget-account-export",
      version: 1,
      exported_at: now.toISOString(),
      account: u ? Object.fromEntries(Object.entries(u).map(([k, v]) => [k, plain(v)])) : null,
      memberships: memberships.map((m) => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, plain(v)]))),
    };
  });
}

export interface CloseDeps {
  stripe: Stripe | null;
  bank: BankDeps | null;
}

async function checkPassword(sql: Sql, userId: string, password: string): Promise<void> {
  const [u] = await asUser(sql, userId, (tx) => tx`SELECT password_hash FROM users WHERE id = ${userId}`);
  if (!(await verifyPassword(password, (u?.password_hash as string | null) ?? null))) throw badInput("That password is not right.");
}

/**
 * Close one budget for good: billing canceled, bank links removed, then every row gone. Only
 * its owner, who confirms with their password. Outside services go first, so a failure there
 * leaves the budget as it was and the owner can try again.
 */
export async function closeTenant(
  sql: Sql,
  who: { userId: string; tenantId: string },
  deps: CloseDeps,
  password: string,
  reason: "owner_closed" | "account_deleted" = "owner_closed",
): Promise<void> {
  await checkPassword(sql, who.userId, password);
  await closeOwnedTenant(sql, who, deps, reason);
}

/**
 * The close itself, with no password check. Callers have already confirmed who is asking: the
 * owner by password (closeTenant), or an admin on the back office (adminDelete).
 */
export async function closeOwnedTenant(
  sql: Sql,
  who: { userId: string; tenantId: string },
  deps: CloseDeps,
  reason: "owner_closed" | "account_deleted" | "admin_deleted",
): Promise<void> {
  const pre = await withTenant(sql, who, async (tx) => {
    const [m] = await tx`SELECT role FROM user_tenant_memberships WHERE user_id = ${who.userId} AND tenant_id = ${who.tenantId} AND active`;
    if (!m || m.role !== "owner") throw forbidden("Only the owner can close this budget.");
    const subs = await tx`SELECT stripe_subscription_id FROM subscriptions WHERE status <> 'canceled'`;
    const links = await tx`SELECT id, sealed_token FROM connections WHERE status <> 'removed' AND sealed_token IS NOT NULL`;
    return { subs: subs.map((s) => s.stripe_subscription_id as string), tokens: links.map((l) => l.sealed_token as string) };
  });
  if (pre.subs.length) {
    if (!deps.stripe) throw new LbError("CONFLICT", "Billing could not be reached to cancel the plan. Try again later or email support@livingbudget.com.");
    for (const id of pre.subs) {
      try {
        await deps.stripe.request("DELETE", `/v1/subscriptions/${encodeURIComponent(id)}`);
      } catch (e) {
        // Already canceled at Stripe counts as canceled.
        if (!(e instanceof Error && /resource_missing/.test(e.message))) {
          console.error("close: subscription cancel failed", { error: (e as Error).message });
          throw new LbError("CONFLICT", "The plan could not be canceled just now, so nothing was closed. Try again in a few minutes.");
        }
      }
    }
  }
  if (pre.tokens.length) {
    if (!deps.bank) throw new LbError("CONFLICT", "Bank links could not be reached to remove them. Try again later or email support@livingbudget.com.");
    for (const sealed of pre.tokens) {
      try {
        await deps.bank.plaid.removeItem(unseal(sealed, TOKEN_PURPOSE, deps.bank.sealKey));
      } catch (e) {
        if (!(e instanceof PlaidError && (e.code === "ITEM_NOT_FOUND" || e.code === "INVALID_ACCESS_TOKEN"))) {
          console.error("close: bank link removal failed", { error: (e as Error).message });
          throw new LbError("CONFLICT", "A bank link could not be removed just now, so nothing was closed. Try again in a few minutes.");
        }
      }
    }
  }
  await asUser(sql, who.userId, (tx) => tx`SELECT lb_tenant_purge(${who.tenantId}, ${reason})`);
}

/** The phrase a person types to confirm deleting their login. */
export const DELETE_PHRASE = "DELETE";

/**
 * Delete a login: close every budget it owns, leave the others, scrub the login, and send one
 * note to the old email. Returns how many budgets were closed.
 */
export async function deleteAccount(sql: Sql, userId: string, deps: CloseDeps, mailer: Mailer, input: { password: string; confirm: string }): Promise<number> {
  if (input.confirm.trim() !== DELETE_PHRASE) throw badInput(`Type ${DELETE_PHRASE} to confirm.`);
  await checkPassword(sql, userId, input.password);
  const owned = await asUser(sql, userId, (tx) => tx`SELECT tenant_id FROM user_tenant_memberships WHERE user_id = ${userId} AND role = 'owner' AND active`);
  for (const t of owned) await closeTenant(sql, { userId, tenantId: t.tenant_id as string }, deps, input.password, "account_deleted");
  const [r] = await asUser(sql, userId, (tx) => tx`SELECT lb_user_scrub() AS email`);
  const email = (r?.email as string | null) ?? null;
  if (email) {
    try {
      await mailer.send(
        simpleMail(email, "Your Living Budget account is deleted", [
          "Hi,",
          owned.length
            ? `Your Living Budget account and the ${owned.length === 1 ? "budget" : `${owned.length} budgets`} you owned are deleted, along with any plan and bank links they had.`
            : "Your Living Budget account is deleted.",
          "If you did not do this, reply to this email right away.",
        ]),
      );
    } catch (e) {
      console.error("goodbye email failed", { error: (e as Error).message });
    }
  }
  return owned.length;
}

/** Budgets a login owns, for the delete warning. */
export async function ownedTenantCount(tx: Tx, userId: string): Promise<number> {
  const [r] = await tx`SELECT count(*)::int AS n FROM user_tenant_memberships WHERE user_id = ${userId} AND role = 'owner' AND active`;
  return Number(r?.n ?? 0);
}
