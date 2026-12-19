import { withTenant, type Sql, type Tx } from "@livingbudget/db";
import {
  ALLOW_PROMOTION_CODES,
  TRIAL_COLLECT_PAYMENT_METHOD,
  TRIAL_PERIOD_DAYS,
  basePrice,
  checkoutSubmitMessage,
  extraPrice,
  priceByLookup,
  type Interval,
  type PaidPlan,
  type Stripe,
} from "@livingbudget/connectors";
import { callerIn, type Caller } from "./access.js";
import { audit, track } from "./audit.js";
import { extraAccountsFor, linkedAccountCount } from "./bank.js";
import { badInput, forbidden, LbError } from "./errors.js";

// Stripe Billing (spec 4.3). Checkout and the customer portal are Stripe's own pages. Only a
// verified webhook changes a plan, through lb_billing_apply; entitlements stay the one gate.

const canBill = (c: Caller) => c.role === "owner" || c.role === "co_owner";

export interface BillingState {
  plan: string;
  interval: Interval | null;
  status: string;
  periodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
  hasCustomer: boolean;
  linkedAccounts: number;
  extraAccounts: number;
  canBill: boolean;
}

export async function billingState(tx: Tx, c: Caller): Promise<BillingState> {
  const [e] = await tx`SELECT plan, billing_interval, status FROM entitlements`;
  const [s] = await tx`SELECT current_period_end, cancel_at_period_end FROM subscriptions WHERE status <> 'canceled'`;
  const [cust] = await tx`SELECT 1 AS x FROM billing_customers`;
  const linked = await linkedAccountCount(tx);
  return {
    plan: c.plan,
    interval: (e?.billing_interval as Interval | null) ?? null,
    status: (e?.status as string) ?? "active",
    periodEnd: (s?.current_period_end as Date | null) ?? null,
    cancelAtPeriodEnd: Boolean(s?.cancel_at_period_end),
    hasCustomer: !!cust,
    linkedAccounts: linked,
    extraAccounts: c.plan === "personal_paid" ? extraAccountsFor(linked) : 0,
    canBill: canBill(c),
  };
}

const PLANS_FOR_MODE: Record<string, PaidPlan[]> = { personal: ["personal_paid"], business: ["business_paid", "business_multi", "plugin_pro"] };

/** Stripe Checkout for a paid plan. Returns the page to send the person to. */
export async function startCheckout(
  sql: Sql,
  who: { userId: string; tenantId: string },
  stripe: Stripe,
  input: { plan: PaidPlan; interval: Interval; appUrl: string; sites?: number; returnPath?: string },
): Promise<string> {
  if (input.interval !== "month" && input.interval !== "year") throw badInput("Pick monthly or yearly.");
  // The Pro plugin is annual only, sold per site (spec 4.1).
  const sites = input.plan === "plugin_pro" ? (input.sites ?? 1) : 1;
  if (input.plan === "plugin_pro" && (input.interval !== "year" || !Number.isInteger(sites) || sites < 1 || sites > 100)) {
    throw badInput("The Pro plugin is yearly, for 1 to 100 sites.");
  }
  const pre = await withTenant(sql, who, async (tx) => {
    const c = await callerIn(tx, who.userId, who.tenantId);
    if (!canBill(c)) throw forbidden("Only an owner can change the plan.");
    const [t] = await tx`SELECT mode, name FROM tenants`;
    if (!PLANS_FOR_MODE[t!.mode as string]?.includes(input.plan)) throw badInput("That plan is not offered for this account.");
    const [live] = await tx`SELECT 1 AS x FROM subscriptions WHERE status <> 'canceled'`;
    if (live) throw new LbError("CONFLICT", "This account already has a plan. Use Manage billing to change it.");
    const [u] = await tx`SELECT email FROM users WHERE id = ${who.userId}`;
    const [cust] = await tx`SELECT stripe_customer_id FROM billing_customers`;
    return {
      name: t!.name as string,
      email: (u?.email as string) ?? undefined,
      customer: (cust?.stripe_customer_id as string | undefined) ?? null,
      linked: await linkedAccountCount(tx),
    };
  });

  let customer = pre.customer;
  if (!customer) {
    const made = await stripe.request<{ id: string }>("POST", "/v1/customers", { name: pre.name, email: pre.email, metadata: { tenant_id: who.tenantId } }, `lb-customer-${who.tenantId}`);
    customer = await withTenant(sql, who, async (tx) => {
      await tx`INSERT INTO billing_customers (tenant_id, stripe_customer_id) VALUES (${who.tenantId}, ${made.id}) ON CONFLICT (tenant_id) DO NOTHING`;
      const [row] = await tx`SELECT stripe_customer_id FROM billing_customers`;
      return row!.stripe_customer_id as string;
    });
  }

  const items: { price: string; quantity: number }[] = [{ price: await stripe.priceId(basePrice(input.plan, input.interval).lookupKey), quantity: sites }];
  const extra = input.plan === "personal_paid" ? extraAccountsFor(pre.linked) : 0;
  if (extra > 0) items.push({ price: await stripe.priceId(extraPrice(input.interval).lookupKey), quantity: extra });
  const root = `${input.appUrl.replace(/\/$/, "")}/app/${who.tenantId}`;
  const wordpress = input.returnPath === "wordpress";
  const back = `${root}/${wordpress ? "wordpress" : "billing"}`;
  const session = await stripe.request<{ url: string }>("POST", "/v1/checkout/sessions", {
    mode: "subscription",
    customer,
    client_reference_id: who.tenantId,
    line_items: items,
    payment_method_collection: TRIAL_COLLECT_PAYMENT_METHOD ? "always" : "if_required",
    subscription_data: {
      metadata: { tenant_id: who.tenantId },
      trial_period_days: TRIAL_PERIOD_DAYS,
      trial_settings: { end_behavior: { missing_payment_method: "cancel" } },
    },
    custom_text: { submit: { message: checkoutSubmitMessage(input.plan, input.interval) } },
    allow_promotion_codes: ALLOW_PROMOTION_CODES,
    // WordPress Pro checkout returns to the WordPress page. Plan checkout lands in the budget workspace.
    success_url: wordpress ? `${back}?checkout=done` : `${root}?welcome=1`,
    cancel_url: `${back}?checkout=canceled`,
  });
  await withTenant(sql, who, async (tx) => track(tx, { tenantId: who.tenantId, userId: who.userId }, "billing.checkout_started", { plan: input.plan }));
  return session.url;
}

/** Stripe's customer portal: change plan, card, invoices or cancel. */
export async function portalUrl(sql: Sql, who: { userId: string; tenantId: string }, stripe: Stripe, appUrl: string): Promise<string> {
  const customer = await withTenant(sql, who, async (tx) => {
    const c = await callerIn(tx, who.userId, who.tenantId);
    if (!canBill(c)) throw forbidden("Only an owner can manage billing.");
    const [cust] = await tx`SELECT stripe_customer_id FROM billing_customers`;
    if (!cust) throw badInput("There is no billing yet. Pick a plan first.");
    return cust.stripe_customer_id as string;
  });
  const s = await stripe.request<{ url: string }>("POST", "/v1/billing_portal/sessions", {
    customer,
    return_url: `${appUrl.replace(/\/$/, "")}/app/${who.tenantId}/billing`,
  });
  return s.url;
}

interface StripeSubscription {
  id: string;
  customer: string;
  status: string;
  cancel_at_period_end?: boolean;
  current_period_end?: number;
  items: { data: { id: string; quantity?: number; current_period_end?: number; price: { lookup_key?: string | null } }[] };
}

const STATUS: Record<string, "active" | "past_due" | "canceled" | "paused"> = {
  active: "active",
  trialing: "active",
  past_due: "past_due",
  unpaid: "past_due",
  canceled: "canceled",
  incomplete_expired: "canceled",
  paused: "paused",
};

/** What a subscription means for the plan, or null for one this app did not sell. */
export function readSubscription(sub: StripeSubscription) {
  let base: ReturnType<typeof priceByLookup> = null;
  let extraItem: string | null = null;
  let extraQty = 0;
  let baseQty = 1;
  let periodEnd = sub.current_period_end ?? null;
  for (const it of sub.items?.data ?? []) {
    const p = priceByLookup(it.price?.lookup_key);
    if (!p) continue;
    if (p.extra) {
      extraItem = it.id;
      extraQty = it.quantity ?? 0;
    } else {
      base = p;
      baseQty = it.quantity ?? 1;
    }
    periodEnd = periodEnd ?? it.current_period_end ?? null;
  }
  const status = STATUS[sub.status];
  if (!base || !status) return null;
  // Pro plugin sites paid for: the quantity on a plugin_pro subscription; Business and
  // Multi-Entity include one site (spec 4.3 gap default).
  const pluginSites = base.plan === "plugin_pro" ? baseQty : base.plan === "personal_paid" ? 0 : 1;
  return { plan: base.plan, interval: base.interval, status, periodEnd: periodEnd ? new Date(periodEnd * 1000) : null, extraItem, extraQty, pluginSites };
}

export interface StripeEvent {
  id: string;
  type: string;
  data: { object: Record<string, unknown> };
}

const SUB_EVENTS = new Set([
  "checkout.session.completed",
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "customer.subscription.paused",
  "customer.subscription.resumed",
]);

/**
 * Apply a verified Stripe event once. The subscription is read fresh from Stripe, so events
 * that arrive out of order still land on what Stripe has now. The event claim and the plan
 * change commit together; a failure leaves the event for Stripe to send again.
 */
export async function handleStripeEvent(sql: Sql, stripe: Stripe, ev: StripeEvent): Promise<"applied" | "ignored" | "duplicate"> {
  if (!SUB_EVENTS.has(ev.type)) return "ignored";
  const obj = ev.data.object;
  const subId = ev.type === "checkout.session.completed" ? (obj.subscription as string | null) : (obj.id as string);
  if (!subId) return "ignored";
  const sub = await stripe.request<StripeSubscription>("GET", `/v1/subscriptions/${encodeURIComponent(subId)}`);
  const read = readSubscription(sub);
  const [t] = await sql`SELECT lb_billing_tenant_of(${sub.customer}) AS tenant_id`;
  const tenantId = (t?.tenant_id as string | null) ?? null;
  return sql.begin(async (tx) => {
    const [claim] = await tx`SELECT lb_billing_event_claim(${ev.id}, ${ev.type}) AS fresh`;
    if (!claim!.fresh) return "duplicate" as const;
    if (!read || !tenantId || read.status === undefined) return "ignored" as const;
    await tx`SELECT lb_billing_apply(${tenantId}, ${sub.customer}, ${sub.id}, ${read.plan}, ${read.interval}, ${read.status}, ${sub.status},
      ${read.periodEnd}, ${Boolean(sub.cancel_at_period_end)}, ${read.extraItem}, ${read.extraQty})`;
    await tx`SELECT lb_billing_plugin_sites(${tenantId}, ${sub.id}, ${read.pluginSites})`;
    return "applied" as const;
  });
}

/**
 * Keep the extra linked account item in step with the accounts linked now (Personal: two
 * included, then one each). Stripe prorates; its webhook then records the new quantity.
 */
export async function syncExtraAccounts(sql: Sql, tenantId: string, stripe: Stripe): Promise<number | null> {
  const s = await withTenant(sql, { tenantId }, async (tx) => {
    const [row] = await tx`SELECT stripe_subscription_id, plan, billing_interval, status, extra_item_id, extra_quantity FROM subscriptions`;
    if (!row || row.plan !== "personal_paid" || row.status === "canceled") return null;
    return { sub: row.stripe_subscription_id as string, interval: row.billing_interval as Interval, item: (row.extra_item_id as string | null) ?? null, qty: Number(row.extra_quantity), want: extraAccountsFor(await linkedAccountCount(tx)) };
  });
  if (!s || s.want === s.qty) return null;
  if (s.item) {
    await stripe.request("POST", `/v1/subscription_items/${encodeURIComponent(s.item)}`, { quantity: s.want, proration_behavior: "create_prorations" }, `lb-extra-${s.item}-${s.qty}-${s.want}`);
  } else if (s.want > 0) {
    await stripe.request(
      "POST",
      "/v1/subscription_items",
      { subscription: s.sub, price: await stripe.priceId(extraPrice(s.interval).lookupKey), quantity: s.want, proration_behavior: "create_prorations" },
      `lb-extra-${s.sub}-new-${s.want}`,
    );
  } else return null;
  await withTenant(sql, { tenantId }, async (tx) => audit(tx, { tenantId, userId: null, process: "billing" }, "billing.extra_accounts", { type: "tenant", id: tenantId }, { extra: s.qty }, { extra: s.want }));
  return s.want;
}
