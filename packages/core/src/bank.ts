import { withTenant, type Sql, type Tx } from "@livingbudget/db";
import {
  accountTypeOf,
  INCLUDED_LINKED_ACCOUNTS,
  isCardPaymentIn,
  PlaidError,
  plaidAmountCents,
  pullChanges,
  seal,
  unseal,
  type Plaid,
  type PlaidTransaction,
} from "@livingbudget/connectors";
import { categorize, detectTransfers, normalizePayee } from "@livingbudget/ingest";
import { callerIn, processCaller, requireEdit, requireFeature, type Caller } from "./access.js";
import { audit, track } from "./audit.js";
import { badInput, LbError, notFound } from "./errors.js";

// Live bank sync through Plaid (spec 3.1, Personal Paid). Access tokens are sealed before they
// are stored and opened only to call Plaid. Network calls happen outside database
// transactions; each write is its own tenant transaction.

const TOKEN_PURPOSE = "plaid_access_token";

export interface BankDeps {
  plaid: Plaid;
  /** Where Plaid sends webhooks, for example https://app.example.com/api/webhooks/plaid. */
  webhookUrl?: string;
  /** Where Plaid sends the person back after signing in at their bank. */
  redirectUri?: string;
  sealKey?: string;
}

/** Plaid errors that mean the person must sign in to their bank again. */
const RELINK_CODES = new Set(["ITEM_LOGIN_REQUIRED", "PENDING_EXPIRATION", "PENDING_DISCONNECT", "USER_PERMISSION_REVOKED", "ACCESS_NOT_GRANTED", "NO_ACCOUNTS"]);

function bankCaller(c: Caller): void {
  requireFeature(c, "bank_link");
  requireEdit(c);
}

/**
 * Manual sync and relink from the app. Viewers and contributors cannot start a Plaid
 * pull. The plan's bank_link check stays in syncConnection, which pauses rather than
 * refusing when a paid plan has ended.
 */
export function requireManualBankSync(c: Caller): void {
  requireEdit(c);
}

/** A Link token to add a bank, or (with a connection) to fix its sign in. */
export async function bankLinkToken(sql: Sql, who: { userId: string; tenantId: string }, deps: BankDeps, connectionId?: string): Promise<string> {
  const token = await withTenant(sql, who, async (tx) => {
    bankCaller(await callerIn(tx, who.userId, who.tenantId));
    if (!connectionId) return null;
    const [cn] = await tx`SELECT sealed_token FROM connections WHERE id = ${connectionId} AND status <> 'removed'`;
    if (!cn?.sealed_token) throw notFound("That bank link");
    return unseal(cn.sealed_token as string, TOKEN_PURPOSE, deps.sealKey);
  });
  // The tenant id is an opaque id; no name or email goes to Plaid here.
  return deps.plaid.linkToken({
    clientUserId: who.tenantId,
    webhook: deps.webhookUrl,
    accessToken: token ?? undefined,
    ...(deps.redirectUri ? { redirectUri: deps.redirectUri } : {}),
  });
}

/**
 * Finish Link: swap the public token, store the sealed access token and the item's accounts,
 * then pull the first history. Linking the same item again only refreshes its token.
 */
export async function linkBank(sql: Sql, who: { userId: string; tenantId: string }, deps: BankDeps, publicToken: string) {
  if (!/^public-[a-z]+-[0-9a-f-]{8,}$/i.test(publicToken)) throw badInput("That bank sign in did not finish. Try again.");
  await withTenant(sql, who, async (tx) => bankCaller(await callerIn(tx, who.userId, who.tenantId)));
  const { accessToken, itemId } = await deps.plaid.exchange(publicToken);
  const { accounts, institutionId } = await deps.plaid.accounts(accessToken);
  const institution = institutionId ? await deps.plaid.institutionName(institutionId) : null;
  const sealed = seal(accessToken, TOKEN_PURPOSE, deps.sealKey);

  const connectionId = await withTenant(sql, who, async (tx) => {
    const c = await callerIn(tx, who.userId, who.tenantId);
    bankCaller(c);
    const [cn] = await tx`INSERT INTO connections (tenant_id, provider, item_id, sealed_token, institution, status, created_by)
      VALUES (${c.tenantId}, 'plaid', ${itemId}, ${sealed}, ${institution?.slice(0, 120) ?? null}, 'active', ${c.userId})
      ON CONFLICT (provider, item_id) DO UPDATE SET sealed_token = EXCLUDED.sealed_token, status = 'active', last_error = NULL
      RETURNING id, tenant_id`;
    if (cn!.tenant_id !== c.tenantId) throw notFound("That bank link");
    const id = cn!.id as string;
    for (const a of accounts) {
      const name = (a.name || a.official_name || "Bank account").slice(0, 80);
      const mask = a.mask && /^[0-9A-Za-z]{2,4}$/.test(a.mask) ? a.mask : null;
      await tx`INSERT INTO accounts (tenant_id, source, institution, name, mask, type, connection_id, provider_account_id)
        VALUES (${c.tenantId}, 'plaid', ${institution?.slice(0, 120) ?? null}, ${name}, ${mask}, ${accountTypeOf(a.type, a.subtype)}, ${id}, ${a.account_id})
        ON CONFLICT (tenant_id, connection_id, provider_account_id) WHERE provider_account_id IS NOT NULL
        DO UPDATE SET active = true, name = EXCLUDED.name`;
    }
    await audit(tx, c, "bank.link", { type: "connection", id }, null, { institution, accounts: accounts.length });
    await track(tx, c, "bank.linked", { count: accounts.length });
    return id;
  });
  const synced = await syncConnection(sql, who.tenantId, connectionId, deps);
  return { connectionId, accounts: accounts.length, ...synced };
}

export interface SyncResult {
  added: number;
  updated: number;
  removed: number;
  skipped: number;
  status: "active" | "needs_relink" | "paused";
}

/** Our row for one Plaid transaction, or null when it is not kept (pending, other currency). */
function rowOf(t: PlaidTransaction): { date: string; cents: bigint; payee: string } | null {
  // Gap default: pending transactions are left out until they post. Plaid gives the posted one
  // a new id and takes the pending one back, so keeping pending rows would only churn.
  if (t.pending) return null;
  if (t.iso_currency_code && t.iso_currency_code !== "USD") return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(t.date)) return null;
  const payee = (t.merchant_name || t.name || "").trim().slice(0, 200);
  return { date: t.date, cents: plaidAmountCents(t.amount), payee };
}

/**
 * Pull a connection's changes since its cursor and apply them in one tenant transaction.
 * Without bank linking on the plan (a downgrade), nothing is pulled and the cursor stays, so
 * nothing is lost when it is turned back on. Accounts the person turned off are skipped.
 */
export async function syncConnection(sql: Sql, tenantId: string, connectionId: string, deps: BankDeps): Promise<SyncResult> {
  const pre = await withTenant(sql, { tenantId }, async (tx) => {
    const c = await processCaller(tx, tenantId, "bank_sync");
    const [cn] = await tx`SELECT sealed_token, sync_cursor, status FROM connections WHERE id = ${connectionId}`;
    if (!cn || cn.status === "removed" || !cn.sealed_token) return null;
    return { allowed: c.features.has("bank_link"), token: cn.sealed_token as string, cursor: (cn.sync_cursor as string | null) ?? null, status: cn.status as string };
  });
  if (!pre) throw notFound("That bank link");
  const out: SyncResult = { added: 0, updated: 0, removed: 0, skipped: 0, status: "active" };
  if (!pre.allowed) return { ...out, status: "paused" };

  let changes;
  try {
    changes = await pullChanges(deps.plaid, unseal(pre.token, TOKEN_PURPOSE, deps.sealKey), pre.cursor);
  } catch (e) {
    if (e instanceof PlaidError) {
      const relink = RELINK_CODES.has(e.code);
      await withTenant(sql, { tenantId }, async (tx) => {
        await tx`UPDATE connections SET status = ${relink ? "needs_relink" : pre.status}, last_error = ${e.code.slice(0, 200)} WHERE id = ${connectionId}`;
      });
      if (relink) return { ...out, status: "needs_relink" };
    }
    throw e;
  }

  await withTenant(sql, { tenantId }, async (tx) => {
    const c = await processCaller(tx, tenantId, "bank_sync");
    // The plan may have ended while Plaid was answering. Save nothing and keep the cursor.
    if (!c.features.has("bank_link")) {
      out.status = "paused";
      return;
    }
    // Another sync applied these pages first: its cursor moved, so this one does nothing.
    const claim = await tx`UPDATE connections SET sync_cursor = ${changes.cursor}, last_sync_at = now(), last_error = NULL, status = 'active'
      WHERE id = ${connectionId} AND sync_cursor IS NOT DISTINCT FROM ${pre.cursor} RETURNING id`;
    if (!claim.length) return;

    const accts = await tx`SELECT id, provider_account_id, sync_on, active, type FROM accounts WHERE connection_id = ${connectionId}`;
    const byPlaid = new Map(accts.map((a) => [a.provider_account_id as string, a]));
    const rules = (await tx`SELECT category_id, payee_contains, amount_min_cents, amount_max_cents, account_id
        FROM categorization_rules WHERE active ORDER BY position, id`).map((r) => ({
      categoryId: r.category_id as string,
      payeeContains: (r.payee_contains as string | null) ?? null,
      amountMinCents: (r.amount_min_cents as bigint | null) ?? null,
      amountMaxCents: (r.amount_max_cents as bigint | null) ?? null,
      accountId: (r.account_id as string | null) ?? null,
    }));
    const cats = (await tx`SELECT id, name FROM categories WHERE active`).map((r) => ({ id: r.id as string, name: r.name as string }));
    const dates: string[] = [];

    for (const t of changes.added) {
      const a = byPlaid.get(t.account_id);
      const row = rowOf(t);
      if (!a || !a.active || !a.sync_on || !row) {
        out.skipped += 1;
        continue;
      }
      const cat = categorize({ payee: row.payee, amountCents: row.cents, accountId: a.id as string, fileCategory: null }, rules, cats);
      // A payment received on a card is not income, even when the account that paid it is not
      // linked. It is left out of the budget now and can still pair with the paying side later.
      const cardPayment = isCardPaymentIn(t, a.type as string);
      const ins = await tx`INSERT INTO transactions (tenant_id, account_id, posted_date, amount_cents, payee, normalized_payee, category_id,
          source, source_ref, fingerprint, transfer, unpaired_card_payment)
        VALUES (${tenantId}, ${a.id as string}, ${row.date}, ${row.cents}, ${row.payee}, ${normalizePayee(row.payee)}, ${cat.categoryId},
          'plaid', ${t.transaction_id}, ${`plaid:${t.transaction_id}`}, ${cardPayment}, ${cardPayment})
        ON CONFLICT (tenant_id, fingerprint) DO NOTHING RETURNING id`;
      if (ins.length) {
        out.added += 1;
        dates.push(row.date);
      }
    }
    for (const t of changes.modified) {
      const a = byPlaid.get(t.account_id);
      const row = rowOf(t);
      if (!a || !row) continue;
      // The person's own category and notes stay; only what the bank says changes.
      // On a split, the change in amount goes to the first part (default chosen here) and the
      // other parts follow the date and payee.
      const u = await tx`UPDATE transactions SET posted_date = ${row.date}, payee = ${row.payee}, normalized_payee = ${normalizePayee(row.payee)},
          amount_cents = CASE WHEN split_total_cents IS NULL THEN ${row.cents}::bigint ELSE amount_cents + (${row.cents}::bigint - split_total_cents) END,
          split_total_cents = CASE WHEN split_total_cents IS NULL THEN NULL ELSE ${row.cents}::bigint END
        WHERE account_id = ${a.id as string} AND source = 'plaid' AND source_ref = ${t.transaction_id} RETURNING id`;
      if (u.length) {
        await tx`UPDATE transactions SET posted_date = ${row.date}, payee = ${row.payee}, normalized_payee = ${normalizePayee(row.payee)}
          WHERE split_of IN ${tx(u.map((r) => r.id as string))}`;
      }
      out.updated += u.length;
      if (u.length) dates.push(row.date);
    }
    if (changes.removed.length) {
      for (const a of accts) {
        const [r] = await tx`SELECT lb_remove_synced_transactions(${a.id as string}, ${changes.removed}::text[]) AS n`;
        out.removed += Number(r!.n);
      }
    }

    if (dates.length) {
      dates.sort();
      const cand = await tx`SELECT id, account_id, to_char(posted_date, 'YYYY-MM-DD') AS d, amount_cents FROM transactions
        WHERE (NOT transfer OR unpaired_card_payment) AND split_of IS NULL AND split_total_cents IS NULL AND posted_date BETWEEN (${dates[0]!}::date - 3) AND (${dates[dates.length - 1]!}::date + 3)`;
      const ids = detectTransfers(cand.map((t) => ({ id: t.id as string, accountId: t.account_id as string, postedDate: t.d as string, amountCents: t.amount_cents as bigint })));
      if (ids.size) await tx`UPDATE transactions SET transfer = true, unpaired_card_payment = false WHERE id IN ${tx([...ids])}`;
    }
    await audit(tx, c, "bank.sync", { type: "connection", id: connectionId }, null, { added: out.added, updated: out.updated, removed: out.removed });
  });
  return out;
}

/** Linked accounts that count toward the plan: active bank accounts with sync on. */
export async function linkedAccountCount(tx: Tx): Promise<number> {
  const [r] = await tx`SELECT count(*)::int AS n FROM accounts a JOIN connections c ON c.id = a.connection_id
    WHERE a.source = 'plaid' AND a.active AND a.sync_on AND c.status <> 'removed'`;
  return Number(r!.n);
}

export const extraAccountsFor = (linked: number) => Math.max(0, linked - INCLUDED_LINKED_ACCOUNTS);

/** Turn sync for one linked account on or off. An account turned off stops counting toward the plan. */
export async function setAccountSync(tx: Tx, c: Caller, accountId: string, on: boolean) {
  bankCaller(c);
  const r = await tx`UPDATE accounts SET sync_on = ${on} WHERE id = ${accountId} AND source = 'plaid' RETURNING id`;
  if (!r.length) throw notFound("That account");
  await audit(tx, c, "bank.account_sync", { type: "account", id: accountId }, null, { on });
}

/** Remove a bank link: Plaid forgets the item, the token is dropped, and every transaction stays. */
export async function unlinkBank(sql: Sql, who: { userId: string; tenantId: string }, deps: BankDeps, connectionId: string) {
  const token = await withTenant(sql, who, async (tx) => {
    const c = await callerIn(tx, who.userId, who.tenantId);
    requireEdit(c);
    const [cn] = await tx`SELECT sealed_token FROM connections WHERE id = ${connectionId} AND status <> 'removed'`;
    if (!cn) throw notFound("That bank link");
    return (cn.sealed_token as string | null) ?? null;
  });
  if (token) {
    try {
      await deps.plaid.removeItem(unseal(token, TOKEN_PURPOSE, deps.sealKey));
    } catch (e) {
      // An item Plaid already dropped is gone either way.
      if (!(e instanceof PlaidError && (e.code === "ITEM_NOT_FOUND" || e.code === "INVALID_ACCESS_TOKEN"))) throw e;
    }
  }
  await withTenant(sql, who, async (tx) => {
    const c = await callerIn(tx, who.userId, who.tenantId);
    await tx`UPDATE connections SET status = 'removed', sealed_token = NULL, sync_cursor = NULL WHERE id = ${connectionId}`;
    await tx`UPDATE accounts SET active = false WHERE connection_id = ${connectionId}`;
    await audit(tx, c, "bank.unlink", { type: "connection", id: connectionId });
  });
}

/**
 * Disconnect every linked bank in this budget: Plaid forgets each item and every token is
 * dropped. Used from the two-step sign in screen, so a person can always disconnect a bank
 * even before they set up two-step sign in. Transactions already brought in stay.
 */
export async function unlinkAllBanks(sql: Sql, who: { userId: string; tenantId: string }, deps: BankDeps): Promise<number> {
  const ids = await withTenant(sql, who, async (tx) => {
    requireEdit(await callerIn(tx, who.userId, who.tenantId));
    const rows = await tx`SELECT id FROM connections WHERE provider = 'plaid' AND status <> 'removed'`;
    return rows.map((r) => r.id as string);
  });
  for (const id of ids) await unlinkBank(sql, who, deps, id);
  return ids.length;
}

/** The tenant's bank links and their accounts, for the Accounts screen. Never the token. */
export async function bankLinks(tx: Tx) {
  const links = await tx`SELECT id, institution, status, last_sync_at, last_error FROM connections WHERE status <> 'removed' ORDER BY created_at`;
  const accts = await tx`SELECT id, connection_id, name, mask, type, sync_on FROM accounts WHERE connection_id IS NOT NULL AND active ORDER BY name`;
  return links.map((l) => ({
    id: l.id as string,
    institution: (l.institution as string | null) ?? "Bank",
    status: l.status as "active" | "needs_relink",
    lastSyncAt: (l.last_sync_at as Date | null) ?? null,
    accounts: accts
      .filter((a) => a.connection_id === l.id)
      .map((a) => ({ id: a.id as string, name: a.name as string, mask: (a.mask as string | null) ?? null, type: a.type as string, syncOn: a.sync_on as boolean })),
  }));
}

export interface PlaidWebhook {
  webhook_type?: string;
  webhook_code?: string;
  item_id?: string;
  error?: { error_code?: string } | null;
}

/**
 * Act on a Plaid webhook that was already verified: new transactions start a sync, a broken
 * sign in marks the link for the person to fix. Unknown items and kinds are ignored.
 */
export async function handlePlaidWebhook(sql: Sql, deps: BankDeps, w: PlaidWebhook): Promise<"synced" | "relink" | "ignored"> {
  if (!w.item_id) return "ignored";
  const [hit] = await sql`SELECT tenant_id, connection_id FROM lb_connection_for_item('plaid', ${w.item_id})`;
  if (!hit) return "ignored";
  const tenantId = hit.tenant_id as string;
  const connectionId = hit.connection_id as string;
  const code = w.webhook_code ?? "";
  if (w.webhook_type === "TRANSACTIONS" && (code === "SYNC_UPDATES_AVAILABLE" || code === "DEFAULT_UPDATE" || code === "INITIAL_UPDATE" || code === "HISTORICAL_UPDATE")) {
    const r = await syncConnection(sql, tenantId, connectionId, deps);
    return r.status === "needs_relink" ? "relink" : "synced";
  }
  if (w.webhook_type === "ITEM" && (code === "ERROR" || code === "PENDING_EXPIRATION" || code === "PENDING_DISCONNECT" || code === "USER_PERMISSION_REVOKED")) {
    const reason = (w.error?.error_code ?? code).slice(0, 200);
    if (code === "ERROR" && !RELINK_CODES.has(reason)) return "ignored";
    await withTenant(sql, { tenantId }, async (tx) => {
      const c = await processCaller(tx, tenantId, "bank_webhook");
      await tx`UPDATE connections SET status = 'needs_relink', last_error = ${reason} WHERE id = ${connectionId}`;
      await audit(tx, c, "bank.needs_relink", { type: "connection", id: connectionId }, null, { reason });
    });
    return "relink";
  }
  return "ignored";
}

/** One pass of background sync, for links not synced in the last six hours (webhooks do the rest). */
export async function bankSyncTick(sql: Sql, deps: BankDeps, now = new Date()) {
  const due = await sql`SELECT tenant_id, connection_id FROM lb_live_connections()`;
  const out = { synced: 0, failed: 0 };
  for (const d of due) {
    const [fresh] = await withTenant(sql, { tenantId: d.tenant_id as string }, (tx) =>
      tx`SELECT 1 AS x FROM connections WHERE id = ${d.connection_id as string} AND last_sync_at > ${new Date(now.getTime() - 6 * 3600_000)}`,
    );
    if (fresh) continue;
    try {
      await syncConnection(sql, d.tenant_id as string, d.connection_id as string, deps);
      out.synced += 1;
    } catch (e) {
      out.failed += 1;
      console.error("bank sync failed", { connectionId: d.connection_id, error: e instanceof LbError || e instanceof PlaidError ? e.message : "error" });
    }
  }
  return out;
}
