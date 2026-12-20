import { createHmac, timingSafeEqual } from "node:crypto";
import type { Fetch } from "./plaid.js";

// Stripe Billing over its REST API with fetch (no SDK). Prices are found by lookup key, so no
// price ids live in settings: `pnpm billing:setup` makes them once per Stripe account.

export type PaidPlan = "personal_paid" | "business_paid" | "business_multi" | "plugin_pro";
export type Interval = "month" | "year";

export interface PriceSpec {
  lookupKey: string;
  product: "personal" | "business" | "multi" | "extra_account" | "plugin";
  plan: PaidPlan;
  interval: Interval;
  amountCents: number;
  extra: boolean;
}

// Spec 4.1 and 4.3 (Dave, 12/17/2026: the build spec's prices). Gap default from the spec:
// an extra linked account on an annual Personal plan is $12.00 a year.
export const PRICES: readonly PriceSpec[] = [
  { lookupKey: "personal_paid_monthly", product: "personal", plan: "personal_paid", interval: "month", amountCents: 499, extra: false },
  { lookupKey: "personal_paid_annual", product: "personal", plan: "personal_paid", interval: "year", amountCents: 4800, extra: false },
  { lookupKey: "personal_extra_account_monthly", product: "extra_account", plan: "personal_paid", interval: "month", amountCents: 100, extra: true },
  { lookupKey: "personal_extra_account_annual", product: "extra_account", plan: "personal_paid", interval: "year", amountCents: 1200, extra: true },
  { lookupKey: "business_paid_monthly", product: "business", plan: "business_paid", interval: "month", amountCents: 2900, extra: false },
  { lookupKey: "business_paid_annual", product: "business", plan: "business_paid", interval: "year", amountCents: 27800, extra: false },
  { lookupKey: "business_multi_monthly", product: "multi", plan: "business_multi", interval: "month", amountCents: 5900, extra: false },
  { lookupKey: "business_multi_annual", product: "multi", plan: "business_multi", interval: "year", amountCents: 56600, extra: false },
  // The WordPress/WooCommerce Pro plugin: $99.00 per site per year, annual only; quantity = sites.
  { lookupKey: "plugin_pro_annual", product: "plugin", plan: "plugin_pro", interval: "year", amountCents: 9900, extra: false },
];

export const PRODUCT_NAMES: Record<PriceSpec["product"], string> = {
  personal: "Living Budget Personal",
  business: "Living Budget Business",
  multi: "Living Budget Multi-Entity",
  extra_account: "Extra linked bank account",
  plugin: "Living Budget for WordPress Pro",
};

/** Linked bank accounts included with Personal; each one past this is billed. */
export const INCLUDED_LINKED_ACCOUNTS = 2;

/** The base price of a plan. The Pro plugin is annual only, so it has no monthly price. */
export function basePrice(plan: PaidPlan, interval: Interval): PriceSpec {
  return PRICES.find((p) => p.plan === plan && p.interval === interval && !p.extra)!;
}

export function extraPrice(interval: Interval): PriceSpec {
  return PRICES.find((p) => p.extra && p.interval === interval)!;
}

export function priceByLookup(key: string | null | undefined): PriceSpec | null {
  return PRICES.find((p) => p.lookupKey === key) ?? null;
}

export class StripeError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(`Stripe ${status} ${code}`);
  }
}

/** Stripe's form encoding, nested with brackets. */
export function formEncode(params: Record<string, unknown>, prefix = ""): string[] {
  const out: string[] = [];
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (Array.isArray(v)) {
      v.forEach((x, i) => {
        if (x !== null && typeof x === "object") out.push(...formEncode(x as Record<string, unknown>, `${key}[${i}]`));
        else out.push(`${encodeURIComponent(`${key}[${i}]`)}=${encodeURIComponent(String(x))}`);
      });
    } else if (typeof v === "object") out.push(...formEncode(v as Record<string, unknown>, key));
    else out.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(v))}`);
  }
  return out;
}

export class Stripe {
  private readonly f: Fetch;
  private priceIds = new Map<string, string>();
  constructor(
    private readonly secretKey: string,
    f?: Fetch,
  ) {
    this.f = f ?? (globalThis.fetch as unknown as Fetch);
  }

  get testMode(): boolean {
    return this.secretKey.startsWith("sk_test_") || this.secretKey.startsWith("rk_test_");
  }

  async request<T = Record<string, unknown>>(method: "GET" | "POST" | "DELETE", path: string, params: Record<string, unknown> = {}, idempotencyKey?: string): Promise<T> {
    const q = formEncode(params).join("&");
    const headers: Record<string, string> = { authorization: `Bearer ${this.secretKey}`, "stripe-version": "2025-03-31.basil" };
    let url = `https://api.stripe.com${path}`;
    let body: string | undefined;
    if (method !== "POST") url += q ? `?${q}` : "";
    else {
      headers["content-type"] = "application/x-www-form-urlencoded";
      body = q;
      if (idempotencyKey) headers["idempotency-key"] = idempotencyKey;
    }
    const res = await this.f(url, { method, headers, body });
    const data = (await res.json()) as Record<string, unknown>;
    if (!res.ok) {
      const err = (data.error ?? {}) as Record<string, unknown>;
      throw new StripeError(res.status, String(err.code ?? err.type ?? "error"));
    }
    return data as T;
  }

  /** The price id for a lookup key, cached for the life of the server. */
  async priceId(lookupKey: string): Promise<string> {
    const hit = this.priceIds.get(lookupKey);
    if (hit) return hit;
    const r = await this.request<{ data: { id: string; lookup_key: string }[] }>("GET", "/v1/prices", { "lookup_keys[]": lookupKey, active: true, limit: 1 });
    const p = r.data.find((x) => x.lookup_key === lookupKey);
    if (!p) throw new StripeError(404, `price ${lookupKey} missing; run billing:setup`);
    this.priceIds.set(lookupKey, p.id);
    return p.id;
  }
}

export function stripeFromEnv(env: Record<string, string | undefined> = process.env, f?: Fetch): Stripe | null {
  const key = env.STRIPE_SECRET_KEY;
  return key ? new Stripe(key, f) : null;
}

/**
 * Check a Stripe-Signature header: v1 is the HMAC-SHA256 of "t.body" with the endpoint
 * secret, and t is within five minutes.
 */
export function verifyStripeSignature(body: string, header: string | null, secret: string, nowSeconds = Math.floor(Date.now() / 1000)): boolean {
  if (!header || !secret) return false;
  let t = NaN;
  const sigs: string[] = [];
  for (const part of header.split(",")) {
    const [k, v] = part.split("=", 2);
    if (k === "t") t = Number(v);
    else if (k === "v1" && v) sigs.push(v);
  }
  if (!Number.isFinite(t) || Math.abs(nowSeconds - t) > 300 || !sigs.length) return false;
  const want = createHmac("sha256", secret).update(`${t}.${body}`, "utf8").digest("hex");
  return sigs.some((s) => s.length === want.length && timingSafeEqual(Buffer.from(s), Buffer.from(want)));
}
