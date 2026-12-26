import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withTenant, type Tx } from "@livingbudget/db";
import { testDatabase, type TestDb } from "@livingbudget/db/testing";
import type { Stripe } from "@livingbudget/connectors";
import {
  asSite,
  callerIn,
  createPluginSite,
  createTenant,
  decideFromSite,
  handleStripeEvent,
  LbError,
  listPluginSites,
  ordersFrom,
  readSubscription,
  revokePluginSite,
  runSiteCheckup,
  signUp,
  siteOverview,
  syncWooOrders,
  updatePluginSite,
  verifySiteKey,
  type Caller,
  type SiteAuth,
  type SiteContext,
} from "../src/index.js";

// The WordPress plugin's server side on a real database: site keys, the license, WooCommerce
// orders into sales actuals without duplicates, checkups and decisions from a site, and
// isolation between tenants. Companies, orders and amounts are made up.

let db: TestDb;
let owner: string, tenant: string, other: string, otherTenant: string;
const ids: Record<string, string> = {};
const as = <T>(t: string, u: string, work: (tx: Tx, c: Caller) => Promise<T>) =>
  withTenant(db.app, { tenantId: t, userId: u }, async (tx) => work(tx, await callerIn(tx, u, t)));
const site = <T>(auth: SiteAuth, work: (tx: Tx, c: Caller, s: SiteContext) => Promise<T>) => asSite(db.app, auth, "1.0.0", work);

async function code(p: Promise<unknown>): Promise<string> {
  try {
    await p;
    return "none";
  } catch (e) {
    return e instanceof LbError ? e.code : `other: ${(e as Error).message}`;
  }
}

const order = (id: number, date: string, items: number, extra: Partial<Record<string, unknown>> = {}) => ({
  id,
  date,
  status: "completed",
  currency: "USD",
  items_total_cents: items,
  refunded_cents: 0,
  ...extra,
});

beforeAll(async () => {
  db = await testDatabase();
  owner = (await signUp(db.app, { email: "store@example.test", name: "Made Up", password: "a long test password" }))!;
  tenant = await createTenant(db.app, owner, { mode: "business", name: "Made Up Garden Shop", acceptTerms: true });
  other = (await signUp(db.app, { email: "other@example.test", name: "Other", password: "a long test password" }))!;
  otherTenant = await createTenant(db.app, other, { mode: "business", name: "Other Shop", acceptTerms: true });
  await withTenant(db.app, { tenantId: tenant, userId: owner }, async (tx) => {
    const [e] = await tx`INSERT INTO legal_entities (tenant_id, name) VALUES (${tenant}, 'Made Up Garden Shop LLC') RETURNING id`;
    ids.entity = e!.id as string;
    const [b] = await tx`INSERT INTO budgets (tenant_id, mode, entity_id, budget_year, name, status, activated_at)
      VALUES (${tenant}, 'business', ${ids.entity!}, 2026, 'Plan 2026', 'active', now()) RETURNING id`;
    ids.budget = b!.id as string;
    await tx`INSERT INTO business_budget_inputs (tenant_id, budget_id) VALUES (${tenant}, ${ids.budget!})`;
    await tx`INSERT INTO budget_divisions (tenant_id, budget_id, name, position, forecast_sales_cents) VALUES (${tenant}, ${ids.budget!}, 'Store', 1, 60000000)`;
    const [a] = await tx`INSERT INTO ledger_accounts (tenant_id, entity_id, name, type) VALUES (${tenant}, ${ids.entity!}, 'Rent', 'expense') RETURNING id`;
    for (let m = 1; m <= 12; m++) {
      const mm = String(m).padStart(2, "0");
      await tx`INSERT INTO ledger_monthly_totals (tenant_id, entity_id, account_id, month, net_cents) VALUES (${tenant}, ${ids.entity!}, ${a!.id as string}, ${`2025-${mm}-01`}, 100000)`;
      if (m <= 6) await tx`INSERT INTO ledger_monthly_totals (tenant_id, entity_id, account_id, month, net_cents) VALUES (${tenant}, ${ids.entity!}, ${a!.id as string}, ${`2026-${mm}-01`}, 100000)`;
    }
  });
  await withTenant(db.app, { tenantId: otherTenant, userId: other }, async (tx) => {
    const [e] = await tx`INSERT INTO legal_entities (tenant_id, name) VALUES (${otherTenant}, 'Other LLC') RETURNING id`;
    const [b] = await tx`INSERT INTO budgets (tenant_id, mode, entity_id, budget_year, name, status, activated_at)
      VALUES (${otherTenant}, 'business', ${e!.id as string}, 2026, 'Other plan', 'active', now()) RETURNING id`;
    ids.otherBudget = b!.id as string;
  });
}, 60_000);

afterAll(async () => {
  await db?.close();
});

describe("site keys", () => {
  let key: string;
  let auth: SiteAuth;

  it("an owner makes a key, shown once and kept only as a hash", async () => {
    const made = await as(tenant, owner, (tx, c) => createPluginSite(tx, c, { name: "Garden shop", siteUrl: "https://shop.example.test/", budgetId: ids.budget!, allowDecisions: false }));
    key = made.key;
    ids.site = made.siteId;
    expect(key).toMatch(/^lbk_[A-Za-z0-9_-]{43}$/);
    const stored = await db.owner`SELECT key_hash FROM plugin_site_keys`;
    expect(stored).toHaveLength(1);
    expect(stored[0]!.key_hash).not.toContain(key.slice(4, 20));
    const [s] = await db.owner`SELECT site_url, key_hint FROM plugin_sites WHERE id = ${made.siteId}`;
    expect(s).toEqual({ site_url: "https://shop.example.test", key_hint: key.slice(0, 8) });
    auth = (await verifySiteKey(db.app, key))!;
    expect(auth).toEqual({ siteId: made.siteId, tenantId: tenant, userId: owner });
  });

  it("refuses bad keys, and the app role cannot read key hashes", async () => {
    expect(await verifySiteKey(db.app, "lbk_" + "x".repeat(43))).toBeNull();
    expect(await verifySiteKey(db.app, "not a key")).toBeNull();
    expect(await code(db.app`SELECT * FROM plugin_site_keys`)).toMatch(/permission denied/);
  });

  it("is Free on the Free plan and Pro with Business, one site included", async () => {
    let ov = await site(auth, (tx, c, s) => siteOverview(tx, c, s));
    expect(ov.license).toEqual({ tier: "free", source: null });
    expect(ov.can.salesToBooks).toBe(false);
    await db.owner`UPDATE entitlements SET plan = 'business_paid' WHERE tenant_id = ${tenant}`;
    ov = await site(auth, (tx, c, s) => siteOverview(tx, c, s));
    expect(ov.license).toEqual({ tier: "pro", source: "included_with_business" });
    expect(ov.budget?.id).toBe(ids.budget);
    const second = await as(tenant, owner, (tx, c) => createPluginSite(tx, c, { name: "Second site", siteUrl: "https://two.example.test", budgetId: null, allowDecisions: false }));
    const list = await as(tenant, owner, (tx, c) => listPluginSites(tx, c));
    expect(list.sites.map((s) => [s.name, s.pro])).toEqual([["Garden shop", true], ["Second site", false]]);
    await as(tenant, owner, (tx, c) => revokePluginSite(tx, c, second.siteId));
    expect(await verifySiteKey(db.app, second.key)).toBeNull();
    await db.owner`UPDATE entitlements SET plan = 'free' WHERE tenant_id = ${tenant}`;
  });

  it("Free sites take this month and last month; orders are kept but not posted to the books", async () => {
    const r = await site(auth, (tx, c, s) =>
      syncWooOrders(tx, c, s, [order(1, "2026-07-02", 5000), order(2, "2026-06-20", 7000), order(3, "2026-03-01", 9000)], "2026-07-10"),
    );
    expect(r).toMatchObject({ received: 3, saved: 2, counted: 2, skipped: { too_old: 1, invalid: 0 }, postedToBooks: false });
    // The same limit the plugin is told, so it only sends what will be taken.
    expect(ordersFrom({ pro: false }, "2026-07-10")).toBe("2026-06-01");
    expect(ordersFrom({ pro: true }, "2026-07-10")).toBe("2024-07-01");
    const books = await db.owner`SELECT 1 FROM ledger_accounts WHERE source = 'woocommerce'`;
    expect(books).toHaveLength(0);
  });

  it("with Business, posts store sales to the books once, however often orders are sent", async () => {
    await db.owner`UPDATE entitlements SET plan = 'business_paid' WHERE tenant_id = ${tenant}`;
    const batch = [
      order(1, "2026-07-02", 5000),
      order(2, "2026-06-20", 7000),
      order(4, "2026-03-15", 20000),
      order(5, "2026-03-16", 3000, { status: "cancelled" }),
      order(6, "2026-03-17", 4000, { currency: "EUR" }),
      { id: "x", date: "2026-03-01" },
    ];
    const first = await site(auth, (tx, c, s) => syncWooOrders(tx, c, s, batch, "2026-07-10"));
    expect(first).toMatchObject({ saved: 5, counted: 3, skipped: { invalid: 1, too_old: 0, other_currency: 1 }, postedToBooks: true });
    await site(auth, (tx, c, s) => syncWooOrders(tx, c, s, batch, "2026-07-10"));
    // A refund arrives: the same order, sent again with what was refunded.
    await site(auth, (tx, c, s) => syncWooOrders(tx, c, s, [order(4, "2026-03-15", 20000, { status: "refunded", refunded_cents: 5000 })], "2026-07-10"));
    const totals = await db.owner`SELECT to_char(t.month, 'YYYY-MM') AS month, t.net_cents, t.posting_count FROM ledger_monthly_totals t
      JOIN ledger_accounts a ON a.id = t.account_id WHERE a.source = 'woocommerce' ORDER BY t.month`;
    expect(totals).toEqual([
      { month: "2026-03", net_cents: -15000n, posting_count: 1 },
      { month: "2026-06", net_cents: -7000n, posting_count: 1 },
      { month: "2026-07", net_cents: -5000n, posting_count: 1 },
    ]);
    const ov = await site(auth, (tx, c, s) => siteOverview(tx, c, s));
    expect(ov.storeSales.map((m) => [m.month, m.netSalesCents])).toEqual([
      ["2026-07", 5000n],
      ["2026-06", 7000n],
      ["2026-03", 15000n],
    ]);
  });

  it("runs a checkup, and decides only when the owner allowed it, recorded with the WordPress user", async () => {
    const run = await site(auth, (tx, c, s) => runSiteCheckup(tx, c, s, "2026-07-10"));
    const open = await db.owner`SELECT id, kind FROM proposals WHERE review_id = ${run.reviewId} AND status = 'open' ORDER BY key`;
    expect(open.length).toBeGreaterThan(0);
    const pid = open[0]!.id as string;
    expect(await code(site(auth, (tx, c, s) => decideFromSite(tx, c, s, pid, { action: "decline", wpUser: "admin" })))).toBe("FORBIDDEN");
    await as(tenant, owner, (tx, c) => updatePluginSite(tx, c, ids.site!, { allowDecisions: true }));
    const r = await site(auth, (tx, c, s) => decideFromSite(tx, c, s, pid, { action: "decline", wpUser: "Pat <script>" }));
    expect(r.status).toBe("declined");
    const [log] = await db.owner`SELECT actor_user_id, after FROM audit_log WHERE action = 'plugin.decision'`;
    expect(log).toMatchObject({ actor_user_id: owner, after: { site: "Garden shop", wordpressUser: "Pat script", outcome: "declined" } });
  });

  it("cannot reach another tenant's suggestions or budgets", async () => {
    const [p] = await withTenant(db.app, { tenantId: otherTenant, userId: other }, async (tx) => {
      const [r] = await tx`INSERT INTO reviews (tenant_id, budget_id, kind, run_by, books_through, model_state, summary)
        VALUES (${otherTenant}, ${ids.otherBudget!}, 'manual', ${other}, '2026-06-30', 'skipped', 'x') RETURNING id`;
      return tx`INSERT INTO proposals (tenant_id, review_id, budget_id, key, kind, title, rule_text, from_cents, to_cents, target_type)
        VALUES (${otherTenant}, ${r!.id as string}, ${ids.otherBudget!}, 'sales', 'sales', 'Sales', 'x', 100, 200, 'sales') RETURNING id`;
    });
    expect(await code(site(auth, (tx, c, s) => decideFromSite(tx, c, s, p!.id as string, { action: "decline", wpUser: "x" })))).toBe("NOT_FOUND");
    expect(await code(as(tenant, owner, (tx, c) => updatePluginSite(tx, c, ids.site!, { budgetId: ids.otherBudget! })))).toBe("NOT_FOUND");
  });

  it("stops when the key is revoked", async () => {
    await as(tenant, owner, (tx, c) => revokePluginSite(tx, c, ids.site!));
    expect(await verifySiteKey(db.app, key)).toBeNull();
  });
});

describe("Pro plugin billing", () => {
  it("reads sites from a plugin_pro subscription and records them", async () => {
    const sub = {
      id: "sub_p",
      customer: "cus_P1",
      status: "active",
      items: { data: [{ id: "si_1", quantity: 3, current_period_end: 1_830_000_000, price: { lookup_key: "plugin_pro_annual" } }] },
    };
    expect(readSubscription(sub)).toMatchObject({ plan: "plugin_pro", interval: "year", pluginSites: 3 });
    await db.owner`INSERT INTO billing_customers (tenant_id, stripe_customer_id) VALUES (${otherTenant}, 'cus_P1')`;
    const fake = { request: async () => sub } as unknown as Stripe;
    expect(await handleStripeEvent(db.app, fake, { id: "evt_p1", type: "customer.subscription.created", data: { object: { id: "sub_p" } } })).toBe("applied");
    const [s] = await db.owner`SELECT plan, plugin_sites FROM subscriptions WHERE tenant_id = ${otherTenant}`;
    expect(s).toEqual({ plan: "plugin_pro", plugin_sites: 3 });
    const [e] = await db.owner`SELECT plan FROM entitlements WHERE tenant_id = ${otherTenant}`;
    expect(e!.plan).toBe("plugin_pro");
  });
});
