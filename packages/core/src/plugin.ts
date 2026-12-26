import { randomBytes } from "node:crypto";
import { withTenant, type Sql, type Tx } from "@livingbudget/db";
import type { Month } from "@livingbudget/engine";
import { canAddTransactions, canEditBudget, callerIn, requireEdit, type Caller } from "./access.js";
import { audit, track } from "./audit.js";
import { budgetsList, proposalsList } from "./assistant.js";
import { tokenHash } from "./auth.js";
import { acceptBusinessProposal, runBusinessCheckup } from "./business.js";
import { runPersonalCheckup } from "./checkup.js";
import { acceptProposal, declineProposal } from "./decide.js";
import { badInput, forbidden, notFound } from "./errors.js";
import { checkAmount, loadBudget } from "./plans.js";

// The WordPress/WooCommerce companion plugin (spec 1.2, Phase 3). The plugin is an API client:
// a site key, made here by an owner, lives in the WordPress site's own database and is sent
// server to server. The engine, the checkup and every decision run here, never in WordPress.
//
// A key acts as the person who made it, with their role in the tenant, inside that tenant
// only. If they leave the tenant or the key is revoked, the key stops working.
//
// Gap defaults (spec leaves these open):
// - Decisions from WordPress only when the owner turned them on for that site (Dave,
//   12/18/2026). Each is recorded as the key maker's, with the site and the WordPress user.
// - Pro sites: Business and Multi-Entity include one site (spec 4.3 default); plugin_pro pays
//   per site. The oldest live sites are the Pro ones.
// - Store sales: line totals after discounts, less refunds, without tax or shipping, for
//   orders that are processing, completed or refunded. USD only, like the rest of the app.
// - Free sites ("basic" sync) take orders from this month and last month; Pro sites take up
//   to 24 months of history.
// - Store sales reach a business budget's books only when the plan has business budgets; on
//   other plans the orders are kept and shown, and post to the books after an upgrade.

export const SITE_KEY_SHAPE = /^lbk_[A-Za-z0-9_-]{43}$/;

const canManage = (c: Caller) => (c.role === "owner" || c.role === "co_owner") && !!c.userId && !c.assistant && !c.site;

function cleanSiteUrl(raw: unknown): string {
  if (typeof raw !== "string" || raw.length > 500) throw badInput("Enter the site's address, like https://shop.example.com.");
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    throw badInput("Enter the site's address, like https://shop.example.com.");
  }
  if ((u.protocol !== "https:" && u.protocol !== "http:") || u.username || u.password) throw badInput("The address must start with https://.");
  return `${u.protocol}//${u.host}${u.pathname.replace(/\/+$/, "")}`;
}

const cleanName = (raw: unknown) => {
  const n = typeof raw === "string" ? raw.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 120) : "";
  if (!n) throw badInput("Give the site a name.");
  return n;
};

async function checkBudget(tx: Tx, budgetId: string | null) {
  if (budgetId === null) return null;
  const b = await loadBudget(tx, budgetId);
  if (b.status === "archived") throw badInput("Pick a budget that is not archived.");
  return b;
}

// ---------------------------------------------------------------------------------------------
// Sites and keys, for the WordPress page in the app.

/** Make a site and its key. The key is shown once; only its hash is kept. */
export async function createPluginSite(tx: Tx, c: Caller, input: { name: string; siteUrl: string; budgetId: string | null; allowDecisions: boolean }) {
  if (!canManage(c)) throw forbidden("Only an owner can connect a WordPress site.");
  const name = cleanName(input.name);
  const siteUrl = cleanSiteUrl(input.siteUrl);
  await checkBudget(tx, input.budgetId);
  const key = `lbk_${randomBytes(32).toString("base64url")}`;
  const [s] = await tx`INSERT INTO plugin_sites (tenant_id, name, site_url, budget_id, created_by, allow_decisions, key_hint)
    VALUES (${c.tenantId}, ${name}, ${siteUrl}, ${input.budgetId}, ${c.userId}, ${input.allowDecisions}, ${key.slice(0, 8)})
    RETURNING id`;
  const siteId = s!.id as string;
  await tx`SELECT lb_plugin_key_save(${tokenHash(key)}, ${siteId})`;
  await audit(tx, c, "plugin.site_created", { type: "plugin_site", id: siteId }, null, { name, siteUrl, allowDecisions: input.allowDecisions });
  await track(tx, c, "plugin.site_created", { outcome: input.allowDecisions ? "decisions_on" : "decisions_off" });
  return { siteId, key };
}

export async function updatePluginSite(tx: Tx, c: Caller, siteId: string, input: { budgetId?: string | null; allowDecisions?: boolean }) {
  if (!canManage(c)) throw forbidden("Only an owner can change a WordPress site.");
  const [before] = await tx`SELECT id, budget_id, allow_decisions FROM plugin_sites WHERE id = ${siteId} AND revoked_at IS NULL FOR UPDATE`;
  if (!before) throw notFound("That site");
  const budgetId = input.budgetId === undefined ? (before.budget_id as string | null) : input.budgetId;
  const allow = input.allowDecisions ?? (before.allow_decisions as boolean);
  await checkBudget(tx, budgetId);
  await tx`UPDATE plugin_sites SET budget_id = ${budgetId}, allow_decisions = ${allow} WHERE id = ${siteId}`;
  await audit(tx, c, "plugin.site_changed", { type: "plugin_site", id: siteId },
    { budgetId: before.budget_id, allowDecisions: before.allow_decisions }, { budgetId, allowDecisions: allow });
  if (budgetId !== before.budget_id) await postStoreSales(tx, c, siteId, null);
}

/** Revoke a site: its key stops at once. Its synced orders stay. */
export async function revokePluginSite(tx: Tx, c: Caller, siteId: string) {
  if (!canManage(c)) throw forbidden("Only an owner can disconnect a WordPress site.");
  const [s] = await tx`SELECT id, name FROM plugin_sites WHERE id = ${siteId} AND revoked_at IS NULL FOR UPDATE`;
  if (!s) throw notFound("That site");
  await tx`UPDATE plugin_sites SET revoked_at = now(), revoked_by = ${c.userId} WHERE id = ${siteId}`;
  await audit(tx, c, "plugin.site_revoked", { type: "plugin_site", id: siteId }, null, { name: s.name });
}

/** How many sites get Pro on this plan. */
export async function proSiteAllowance(tx: Tx, c: Pick<Caller, "plan">): Promise<number> {
  if (c.plan !== "business_paid" && c.plan !== "business_multi" && c.plan !== "plugin_pro") return 0;
  const [s] = await tx`SELECT plugin_sites FROM subscriptions WHERE status <> 'canceled'`;
  // A plan set without a subscription row (granted by hand) counts as one site.
  return s ? Math.max(Number(s.plugin_sites), 1) : 1;
}

export interface PluginSiteRow {
  id: string;
  name: string;
  siteUrl: string;
  budgetId: string | null;
  allowDecisions: boolean;
  keyHint: string;
  createdAt: Date;
  lastSeenAt: Date | null;
  pluginVersion: string | null;
  pro: boolean;
  orders: number;
}

export async function listPluginSites(tx: Tx, c: Caller): Promise<{ sites: PluginSiteRow[]; proAllowance: number; canManage: boolean }> {
  const allowance = await proSiteAllowance(tx, c);
  const rows = await tx`SELECT s.id, s.name, s.site_url, s.budget_id, s.allow_decisions, s.key_hint, s.created_at, s.last_seen_at, s.plugin_version,
      (SELECT count(*)::int FROM woo_orders o WHERE o.site_id = s.id) AS orders
    FROM plugin_sites s WHERE s.revoked_at IS NULL ORDER BY s.created_at, s.id`;
  return {
    proAllowance: allowance,
    canManage: canManage(c),
    sites: rows.map((r, i) => ({
      id: r.id as string,
      name: r.name as string,
      siteUrl: r.site_url as string,
      budgetId: (r.budget_id as string | null) ?? null,
      allowDecisions: r.allow_decisions as boolean,
      keyHint: r.key_hint as string,
      createdAt: r.created_at as Date,
      lastSeenAt: (r.last_seen_at as Date | null) ?? null,
      pluginVersion: (r.plugin_version as string | null) ?? null,
      pro: i < allowance,
      orders: Number(r.orders),
    })),
  };
}

// ---------------------------------------------------------------------------------------------
// The plugin's side: a verified key and work inside its tenant.

export interface SiteAuth {
  siteId: string;
  tenantId: string;
  userId: string;
}

/** The live site behind a key, or null. */
export async function verifySiteKey(sql: Sql, key: string): Promise<SiteAuth | null> {
  if (!SITE_KEY_SHAPE.test(key)) return null;
  const [row] = await sql`SELECT * FROM lb_plugin_key_find(${tokenHash(key)})`;
  if (!row) return null;
  return { siteId: row.site_id as string, tenantId: row.tenant_id as string, userId: row.user_id as string };
}

export interface SiteContext {
  id: string;
  name: string;
  siteUrl: string;
  budgetId: string | null;
  allowDecisions: boolean;
  pro: boolean;
}

/** Run plugin work as the key's maker inside the key's tenant. */
export async function asSite<T>(sql: Sql, auth: SiteAuth, pluginVersion: string | null, work: (tx: Tx, c: Caller, site: SiteContext) => Promise<T>): Promise<T> {
  return withTenant(sql, { tenantId: auth.tenantId, userId: auth.userId }, async (tx) => {
    const base = await callerIn(tx, auth.userId, auth.tenantId);
    const [s] = await tx`SELECT id, name, site_url, budget_id, allow_decisions, last_seen_at, plugin_version FROM plugin_sites
      WHERE id = ${auth.siteId} AND revoked_at IS NULL`;
    if (!s) throw notFound("That site");
    const version = pluginVersion && /^[0-9A-Za-z.+-]{1,20}$/.test(pluginVersion) ? pluginVersion : null;
    const seen = s.last_seen_at as Date | null;
    if (!seen || seen.getTime() < Date.now() - 60_000 || (version && version !== s.plugin_version)) {
      await tx`UPDATE plugin_sites SET last_seen_at = now(), plugin_version = coalesce(${version}, plugin_version) WHERE id = ${auth.siteId}`;
    }
    const allowance = await proSiteAllowance(tx, base);
    const [rank] = await tx`SELECT count(*)::int AS n FROM plugin_sites
      WHERE revoked_at IS NULL AND (created_at, id) < (SELECT created_at, id FROM plugin_sites WHERE id = ${auth.siteId})`;
    const site: SiteContext = {
      id: s.id as string,
      name: s.name as string,
      siteUrl: s.site_url as string,
      budgetId: (s.budget_id as string | null) ?? null,
      allowDecisions: s.allow_decisions as boolean,
      pro: Number(rank!.n) < allowance,
    };
    const c: Caller = { ...base, site: { siteId: site.id, name: site.name, allowDecisions: site.allowDecisions } };
    return work(tx, c, site);
  });
}

/** The license answer for GET /api/v1/plugin/license. */
export function siteLicense(c: Caller, site: SiteContext) {
  const included = c.plan === "business_paid" || c.plan === "business_multi";
  return {
    tier: site.pro ? ("pro" as const) : ("free" as const),
    source: site.pro ? (included ? ("included_with_business" as const) : ("plugin_pro" as const)) : null,
  };
}

/** The first day a site may send orders from. Free sites: last month on. Pro sites: 24 months back. */
export const ordersFrom = (site: Pick<SiteContext, "pro">, today: string) => monthsBack(today, site.pro ? 24 : 1);

/** Store sales by month for a site: counted orders only. */
async function storeSales(tx: Tx, siteId: string) {
  const rows = await tx`SELECT to_char(order_month, 'YYYY-MM') AS month, sum(net_sales_cents)::bigint AS net, count(*)::int AS orders
    FROM woo_orders WHERE site_id = ${siteId} AND counted GROUP BY order_month ORDER BY order_month DESC LIMIT 12`;
  return rows.map((r) => ({ month: r.month as string, netSalesCents: r.net as bigint, orders: Number(r.orders) }));
}

/** What the plugin shows: the site, its license, its budget's checkup and the store's sales. */
export async function siteOverview(tx: Tx, c: Caller, site: SiteContext) {
  const [t] = await tx`SELECT name, mode FROM tenants`;
  const budgets = await budgetsList(tx);
  const budget = site.budgetId ? (budgets.find((b) => b.id === site.budgetId) ?? null) : null;
  const checkup = budget ? await proposalsList(tx, budget.id) : null;
  return {
    site: { id: site.id, name: site.name, url: site.siteUrl },
    account: { id: c.tenantId, name: t!.name as string, mode: t!.mode as string, plan: c.plan },
    license: siteLicense(c, site),
    can: {
      runCheckup: !!budget && canEditBudget(c) && c.features.has("checkup") && (budget.mode === "personal" || c.features.has("business_budget")),
      decide: !!budget && site.allowDecisions && canEditBudget(c),
      syncOrders: canAddTransactions(c),
      salesToBooks: budget?.mode === "business" && c.features.has("business_budget"),
    },
    budget,
    checkup,
    storeSales: await storeSales(tx, site.id),
  };
}

/** Run a checkup on the site's budget now, as the app's button does. */
export async function runSiteCheckup(tx: Tx, c: Caller, site: SiteContext, today: string) {
  if (!site.budgetId) throw badInput("Pick a budget for this site in Living Budget first.");
  requireEdit(c);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(today)) throw badInput("Bad date.");
  const budget = await loadBudget(tx, site.budgetId);
  const r =
    budget.mode === "business" ? await runBusinessCheckup(tx, c, budget.id, today) : await runPersonalCheckup(tx, c, budget.id, today.slice(0, 7) as Month);
  await track(tx, c, "plugin.checkup", { mode: budget.mode });
  return { reviewId: r.reviewId, versionNo: r.versionNo, note: r.skippedReason };
}

/** A WordPress user's label for the audit log: short, plain text, never trusted for anything else. */
const wpLabel = (raw: unknown) => (typeof raw === "string" ? raw.replace(/[^\p{L}\p{N} @._'-]/gu, "").trim().slice(0, 80) : "") || "unknown";

/**
 * Accept, accept with an edited amount, or decline a suggestion from WordPress. Only on a site
 * the owner allowed to decide; the same server-side accept as the app runs (the engine is re-run
 * for that key before anything is written). Amounts never come from the plugin except a
 * person's edited amount, recorded as theirs.
 */
export async function decideFromSite(
  tx: Tx,
  c: Caller,
  site: SiteContext,
  proposalId: string,
  input: { action: "accept" | "decline"; editedToCents?: bigint; wpUser: unknown },
) {
  if (!site.allowDecisions) throw forbidden("Decisions for this site are made in Living Budget.");
  if (!site.budgetId) throw notFound("That suggestion");
  const [p] = await tx`SELECT id, budget_id FROM proposals WHERE id = ${proposalId}`;
  if (!p || p.budget_id !== site.budgetId) throw notFound("That suggestion");
  let status: string;
  if (input.action === "decline") {
    await declineProposal(tx, c, proposalId);
    status = "declined";
  } else {
    if (input.editedToCents !== undefined) checkAmount(input.editedToCents);
    const budget = await loadBudget(tx, site.budgetId);
    const opts = input.editedToCents === undefined ? {} : { editedToCents: input.editedToCents };
    const r = budget.mode === "business" ? await acceptBusinessProposal(tx, c, proposalId, opts) : await acceptProposal(tx, c, proposalId, opts);
    status = r.status;
  }
  await audit(tx, c, "plugin.decision", { type: "proposal", id: proposalId }, null, { site: site.name, siteId: site.id, wordpressUser: wpLabel(input.wpUser), outcome: status });
  await track(tx, c, "plugin.decision", { outcome: status === "declined" ? "declined" : "accepted" });
  const [after] = await tx`SELECT status, version_no FROM proposals WHERE id = ${proposalId}`;
  return { status: after!.status as string, budgetVersion: after!.version_no === null ? null : Number(after!.version_no) };
}

// ---------------------------------------------------------------------------------------------
// WooCommerce orders into sales actuals.

export interface WooOrderIn {
  id: unknown;
  date: unknown;
  status: unknown;
  currency: unknown;
  items_total_cents: unknown;
  refunded_cents: unknown;
}

const COUNTED = new Set(["processing", "completed", "refunded"]);
const MAX_CENTS = 100_000_000_000n;
const MAX_ORDERS = 500;

function centsOf(v: unknown): bigint | null {
  if (typeof v === "number" && Number.isSafeInteger(v)) return BigInt(v);
  if (typeof v === "string" && /^-?\d{1,15}$/.test(v)) return BigInt(v);
  return null;
}

function monthsBack(today: string, n: number): string {
  const y = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7)) - 1 - n;
  const d = new Date(Date.UTC(y, m, 1));
  return d.toISOString().slice(0, 10);
}

/**
 * Save orders sent by the plugin. One row per order: sending an order again replaces it, so
 * repeats and later refunds never double count. Then post the affected months to the books.
 */
export async function syncWooOrders(tx: Tx, c: Caller, site: SiteContext, orders: unknown, today: string) {
  if (!canAddTransactions(c)) throw forbidden("This key's owner cannot add actuals.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(today)) throw badInput("Bad date.");
  if (!Array.isArray(orders) || orders.length > MAX_ORDERS) throw badInput(`Send 0 to ${MAX_ORDERS} orders at a time.`);
  const earliest = ordersFrom(site, today);
  const latest = monthsBack(today, -1);
  const skipped = { invalid: 0, too_old: 0, other_currency: 0 };
  const months = new Set<string>();
  let saved = 0;
  let counted = 0;
  for (const raw of orders as WooOrderIn[]) {
    const id = typeof raw?.id === "number" && Number.isSafeInteger(raw.id) && raw.id > 0 ? raw.id : null;
    const date = typeof raw?.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw.date) ? raw.date : null;
    const status = typeof raw?.status === "string" ? raw.status.toLowerCase().replace(/^wc-/, "") : "";
    const currency = typeof raw?.currency === "string" ? raw.currency.toUpperCase() : "";
    const items = centsOf(raw?.items_total_cents);
    const refunded = centsOf(raw?.refunded_cents ?? 0);
    if (!id || !date || !/^[a-z0-9_-]{1,40}$/.test(status) || !/^[A-Z]{3}$/.test(currency) || items === null || refunded === null) {
      skipped.invalid += 1;
      continue;
    }
    const net = items - (refunded < 0n ? -refunded : refunded);
    if (net > MAX_CENTS || net < -MAX_CENTS || items < 0n) {
      skipped.invalid += 1;
      continue;
    }
    const month = `${date.slice(0, 7)}-01`;
    if (month < earliest || month >= latest) {
      skipped.too_old += 1;
      continue;
    }
    if (currency !== "USD") skipped.other_currency += 1;
    const counts = COUNTED.has(status) && currency === "USD";
    const [prior] = await tx`SELECT order_month FROM woo_orders WHERE site_id = ${site.id} AND order_id = ${id}`;
    if (prior) months.add((prior.order_month as Date).toISOString().slice(0, 10));
    await tx`INSERT INTO woo_orders (tenant_id, site_id, order_id, order_month, status, net_sales_cents, currency, counted)
      VALUES (${c.tenantId}, ${site.id}, ${id}, ${month}, ${status}, ${net}, ${currency}, ${counts})
      ON CONFLICT (tenant_id, site_id, order_id) DO UPDATE SET order_month = EXCLUDED.order_month, status = EXCLUDED.status,
        net_sales_cents = EXCLUDED.net_sales_cents, currency = EXCLUDED.currency, counted = EXCLUDED.counted, updated_at = now()`;
    months.add(month);
    saved += 1;
    if (counts) counted += 1;
  }
  const posted = saved ? await postStoreSales(tx, c, site.id, [...months]) : false;
  if (saved) {
    await audit(tx, c, "plugin.orders_synced", { type: "plugin_site", id: site.id }, null, { saved, counted, months: [...months].sort() });
    await track(tx, c, "plugin.orders_synced", { count: saved });
  }
  return { received: orders.length, saved, counted, skipped, postedToBooks: posted };
}

/**
 * Post a site's store sales to the books of its business budget's company: one income
 * account per site, one monthly total per month, recomputed from the saved orders. Only on a
 * plan with business budgets. `months` null means every month the site has orders in.
 */
async function postStoreSales(tx: Tx, c: Caller, siteId: string, months: string[] | null): Promise<boolean> {
  if (!c.features.has("business_budget")) return false;
  const [s] = await tx`SELECT s.name, b.entity_id FROM plugin_sites s JOIN budgets b ON b.id = s.budget_id WHERE s.id = ${siteId} AND b.mode = 'business'`;
  if (!s?.entity_id) return false;
  const entityId = s.entity_id as string;
  let [acct] = await tx`SELECT id FROM ledger_accounts WHERE entity_id = ${entityId} AND source = 'woocommerce' AND source_ref = ${siteId}`;
  if (!acct) {
    const name = `Store sales (${s.name as string})`.slice(0, 120);
    [acct] = await tx`INSERT INTO ledger_accounts (tenant_id, entity_id, account_number, name, type, source, source_ref)
      VALUES (${c.tenantId}, ${entityId}, '', ${name}, 'income', 'woocommerce', ${siteId})
      ON CONFLICT (tenant_id, entity_id, account_number, lower(name)) DO UPDATE SET source_ref = EXCLUDED.source_ref
      RETURNING id`;
  }
  const accountId = acct!.id as string;
  const list = months ?? (await tx`SELECT DISTINCT to_char(order_month, 'YYYY-MM-DD') AS m FROM woo_orders WHERE site_id = ${siteId}`).map((r) => r.m as string);
  for (const m of list) {
    const [sum] = await tx`SELECT coalesce(sum(net_sales_cents), 0)::bigint AS net, count(*)::int AS n FROM woo_orders
      WHERE site_id = ${siteId} AND order_month = ${m} AND counted`;
    // The books store income as a credit: negative.
    const net = -(sum!.net as bigint);
    await tx`INSERT INTO ledger_monthly_totals (tenant_id, entity_id, account_id, month, net_cents, posting_count, source)
      VALUES (${c.tenantId}, ${entityId}, ${accountId}, ${m}, ${net}, ${Number(sum!.n)}, 'woocommerce')
      ON CONFLICT (tenant_id, account_id, month) DO UPDATE SET net_cents = EXCLUDED.net_cents, posting_count = EXCLUDED.posting_count, updated_at = now()`;
  }
  return true;
}
