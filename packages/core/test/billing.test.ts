import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withTenant } from "@livingbudget/db";
import { testDatabase, type TestDb } from "@livingbudget/db/testing";
import type { Stripe } from "@livingbudget/connectors";
import { billingState, callerIn, createTenant, handleStripeEvent, LbError, portalUrl, signUp, startCheckout, syncExtraAccounts } from "../src/index.js";

// Billing with a made up Stripe: checkout per mode, the webhook as the only writer of plans,
// events applied once, the Free fallback, and extra linked accounts. No real prices or keys.

class FakeStripe {
  calls: { method: string; path: string; params: Record<string, unknown>; key?: string }[] = [];
  subs = new Map<string, Record<string, unknown>>();
  n = 0;
  testMode = true;
  async priceId(k: string) {
    return `price_${k}`;
  }
  async request(method: string, path: string, params: Record<string, unknown> = {}, key?: string) {
    this.calls.push({ method, path, params, key });
    if (path === "/v1/customers") return { id: `cus_T${++this.n}` };
    if (path === "/v1/checkout/sessions") return { url: "https://checkout.stripe.test/s" };
    if (path === "/v1/billing_portal/sessions") return { url: "https://billing.stripe.test/p" };
    if (path.startsWith("/v1/subscriptions/")) return this.subs.get(decodeURIComponent(path.split("/").pop()!));
    return {};
  }
}

const sub = (id: string, customer: string, status: string, items: [string, number, string][]) => ({
  id,
  customer,
  status,
  cancel_at_period_end: false,
  items: { data: items.map(([lk, q, iid]) => ({ id: iid, quantity: q, current_period_end: 1_830_000_000, price: { lookup_key: lk } })) },
});

let db: TestDb;
let owner: string, viewer: string, home: string, shop: string;
let stripe: FakeStripe;
const S = () => stripe as unknown as Stripe;
const APP = "https://app.example.test";

beforeAll(async () => {
  db = await testDatabase();
  owner = (await signUp(db.app, { email: "bill@example.test", name: null, password: "a long test password" }))!;
  viewer = (await signUp(db.app, { email: "view@example.test", name: null, password: "a long test password" }))!;
  home = await createTenant(db.app, owner, { mode: "personal", name: "Home", acceptTerms: true });
  shop = await createTenant(db.app, owner, { mode: "business", name: "Shop", acceptTerms: true });
  await db.owner`INSERT INTO user_tenant_memberships (user_id, tenant_id, role) VALUES (${viewer}, ${home}, 'viewer')`;
  stripe = new FakeStripe();
}, 60_000);

afterAll(async () => {
  await db?.close();
});

const code = async (p: Promise<unknown>) => {
  try {
    await p;
    return "none";
  } catch (e) {
    return (e as LbError).code ?? "error";
  }
};

describe("billing", () => {
  it("only offers plans that fit the account, and only to an owner", async () => {
    expect(await code(startCheckout(db.app, { userId: owner, tenantId: home }, S(), { plan: "business_paid", interval: "month", appUrl: APP }))).toBe("BAD_INPUT");
    expect(await code(startCheckout(db.app, { userId: owner, tenantId: shop }, S(), { plan: "personal_paid", interval: "month", appUrl: APP }))).toBe("BAD_INPUT");
    expect(await code(startCheckout(db.app, { userId: viewer, tenantId: home }, S(), { plan: "personal_paid", interval: "month", appUrl: APP }))).toBe("FORBIDDEN");
    expect(await code(portalUrl(db.app, { userId: owner, tenantId: home }, S(), APP))).toBe("BAD_INPUT");
  });

  it("starts checkout with one customer per account", async () => {
    const url = await startCheckout(db.app, { userId: owner, tenantId: home }, S(), { plan: "personal_paid", interval: "year", appUrl: APP });
    expect(url).toBe("https://checkout.stripe.test/s");
    const s = stripe.calls.find((c) => c.path === "/v1/checkout/sessions")!;
    expect(s.params.line_items).toEqual([{ price: "price_personal_paid_annual", quantity: 1 }]);
    expect(s.params.client_reference_id).toBe(home);
    expect(s.params.payment_method_collection).toBe("always");
    expect(s.params.allow_promotion_codes).toBe(false);
    expect(s.params.subscription_data).toMatchObject({
      metadata: { tenant_id: home },
      trial_period_days: 30,
    });
    expect(String((s.params.custom_text as { submit: { message: string } }).submit.message)).toContain("$48.00");
    expect(String((s.params.custom_text as { submit: { message: string } }).submit.message)).toContain("30");
    expect(String(s.params.success_url)).toBe(`${APP}/app/${home}?welcome=1`);
    expect(String(s.params.cancel_url)).toBe(`${APP}/app/${home}/billing?checkout=canceled`);
    await startCheckout(db.app, { userId: owner, tenantId: home }, S(), { plan: "personal_paid", interval: "month", appUrl: APP });
    expect(stripe.calls.filter((c) => c.path === "/v1/customers").length).toBe(1);
    // Nothing changes until Stripe says so.
    const [e] = await db.owner`SELECT plan FROM entitlements WHERE tenant_id = ${home}`;
    expect(e!.plan).toBe("free");
  });

  it("applies a paid subscription from the webhook, once", async () => {
    const [cu] = await db.owner`SELECT stripe_customer_id FROM billing_customers WHERE tenant_id = ${home}`;
    const cus = cu!.stripe_customer_id as string;
    stripe.subs.set("sub_1", sub("sub_1", cus, "active", [["personal_paid_monthly", 1, "si_base"]]));
    const ev = { id: "evt_1", type: "checkout.session.completed", data: { object: { subscription: "sub_1" } } };
    expect(await handleStripeEvent(db.app, S(), ev)).toBe("applied");
    expect(await handleStripeEvent(db.app, S(), ev)).toBe("duplicate");
    const [e] = await db.owner`SELECT plan, billing_interval, status, linked_account_limit FROM entitlements WHERE tenant_id = ${home}`;
    expect(e).toMatchObject({ plan: "personal_paid", billing_interval: "month", status: "active", linked_account_limit: 2 });
    const state = await withTenant(db.app, { tenantId: home, userId: owner }, async (tx) => billingState(tx, await callerIn(tx, owner, home)));
    expect(state).toMatchObject({ plan: "personal_paid", interval: "month", hasCustomer: true, canBill: true });
    expect(state.periodEnd).toBeInstanceOf(Date);
    const [a] = await db.owner`SELECT count(*)::int AS n FROM audit_log WHERE tenant_id = ${home} AND action = 'entitlements.change'`;
    expect(a!.n).toBe(1);
    expect(await code(startCheckout(db.app, { userId: owner, tenantId: home }, S(), { plan: "personal_paid", interval: "month", appUrl: APP }))).toBe("CONFLICT");
    expect(await portalUrl(db.app, { userId: owner, tenantId: home }, S(), APP)).toBe("https://billing.stripe.test/p");
  });

  it("bills linked accounts past two, and records the quantity Stripe confirms", async () => {
    await db.owner`INSERT INTO connections (id, tenant_id, item_id, sealed_token) VALUES ('00000000-0000-4000-8000-000000000001', ${home}, 'item-x', 'v1.x.y.z')`;
    for (const n of [1, 2, 3, 4]) {
      await db.owner`INSERT INTO accounts (tenant_id, source, name, connection_id, provider_account_id) VALUES (${home}, 'plaid', ${`Acct ${n}`}, '00000000-0000-4000-8000-000000000001', ${`pa-${n}`})`;
    }
    expect(await syncExtraAccounts(db.app, home, S())).toBe(2);
    const add = stripe.calls.at(-1)!;
    expect(add.path).toBe("/v1/subscription_items");
    expect(add.params).toMatchObject({ subscription: "sub_1", price: "price_personal_extra_account_monthly", quantity: 2 });
    const [cu] = await db.owner`SELECT stripe_customer_id FROM billing_customers WHERE tenant_id = ${home}`;
    stripe.subs.set("sub_1", sub("sub_1", cu!.stripe_customer_id as string, "active", [["personal_paid_monthly", 1, "si_base"], ["personal_extra_account_monthly", 2, "si_extra"]]));
    expect(await handleStripeEvent(db.app, S(), { id: "evt_2", type: "customer.subscription.updated", data: { object: { id: "sub_1" } } })).toBe("applied");
    const [e] = await db.owner`SELECT extra_linked_accounts FROM entitlements WHERE tenant_id = ${home}`;
    expect(e!.extra_linked_accounts).toBe(2);
    // In step now: nothing to send.
    expect(await syncExtraAccounts(db.app, home, S())).toBeNull();
    await db.owner`UPDATE accounts SET sync_on = false WHERE tenant_id = ${home} AND provider_account_id = 'pa-4'`;
    expect(await syncExtraAccounts(db.app, home, S())).toBe(1);
    expect(stripe.calls.at(-1)!.path).toBe("/v1/subscription_items/si_extra");
  });

  it("falls back to Free when the subscription ends, keeping the records", async () => {
    const [cu] = await db.owner`SELECT stripe_customer_id FROM billing_customers WHERE tenant_id = ${home}`;
    stripe.subs.set("sub_1", sub("sub_1", cu!.stripe_customer_id as string, "canceled", [["personal_paid_monthly", 1, "si_base"]]));
    expect(await handleStripeEvent(db.app, S(), { id: "evt_3", type: "customer.subscription.deleted", data: { object: { id: "sub_1" } } })).toBe("applied");
    const [e] = await db.owner`SELECT plan, status, linked_account_limit FROM entitlements WHERE tenant_id = ${home}`;
    expect(e).toMatchObject({ plan: "free", status: "active", linked_account_limit: 0 });
    const [n] = await db.owner`SELECT count(*)::int AS n FROM accounts WHERE tenant_id = ${home}`;
    expect(n!.n).toBe(4);
  });

  it("ignores events for customers it does not know, and other event kinds", async () => {
    stripe.subs.set("sub_9", sub("sub_9", "cus_Unknown", "active", [["personal_paid_monthly", 1, "si"]]));
    expect(await handleStripeEvent(db.app, S(), { id: "evt_4", type: "customer.subscription.updated", data: { object: { id: "sub_9" } } })).toBe("ignored");
    expect(await handleStripeEvent(db.app, S(), { id: "evt_5", type: "invoice.paid", data: { object: {} } })).toBe("ignored");
  });

  it("will not give a household a business plan even if Stripe says so", async () => {
    const [cu] = await db.owner`SELECT stripe_customer_id FROM billing_customers WHERE tenant_id = ${home}`;
    stripe.subs.set("sub_2", sub("sub_2", cu!.stripe_customer_id as string, "active", [["business_paid_monthly", 1, "si"]]));
    await expect(handleStripeEvent(db.app, S(), { id: "evt_6", type: "customer.subscription.created", data: { object: { id: "sub_2" } } })).rejects.toThrow();
    const [e] = await db.owner`SELECT plan FROM entitlements WHERE tenant_id = ${home}`;
    expect(e!.plan).toBe("free");
    // The failed event was not claimed, so Stripe's retry is still applied (and refused again).
    const [c] = await db.owner`SELECT count(*)::int AS n FROM billing_events WHERE stripe_event_id = 'evt_6'`;
    expect(c!.n).toBe(0);
  });

  it("the app role cannot write plans itself", async () => {
    await expect(withTenant(db.app, { tenantId: home, userId: owner }, (tx) => tx`UPDATE entitlements SET plan = 'personal_paid'`)).rejects.toThrow();
    await expect(withTenant(db.app, { tenantId: home, userId: owner }, (tx) => tx`INSERT INTO subscriptions (tenant_id, stripe_subscription_id, plan, billing_interval, status, stripe_status) VALUES (${home}, 'sub_x', 'personal_paid', 'month', 'active', 'active')`)).rejects.toThrow();
  });
});
