import { basePrice, extraPrice, type Interval, type PaidPlan } from "./stripe.js";

// Public offer switches for livingbudget.com. Change these values here; landing, signup,
// Terms, and Stripe Checkout all read from this file.
// 90A: 30-day free trial with a card on file.
// Dave, 12/25/2026: new households can start on Free with no card (reverses 91A).
// New Year promo codes stay off.

/** Days of free trial on every new paid Checkout. Card is collected up front. */
export const TRIAL_PERIOD_DAYS = 30;

/** Collect a payment method when Checkout starts the trial. */
export const TRIAL_COLLECT_PAYMENT_METHOD = true;

/**
 * New households can start on the Free plan, with no card and no checkout. Default: households
 * only. A new business still starts with a paid plan's trial; existing Free businesses stay.
 */
export const PUBLIC_FREE_TIER = true;

/** True when a signup asks for the public Free plan. */
export const wantsFree = (id: string | null | undefined): boolean => PUBLIC_FREE_TIER && id?.trim().toLowerCase() === "free";

/** Stripe Checkout promotion codes. Off: no New Year or other public promo. */
export const ALLOW_PROMOTION_CODES = false;

export const PAID_PLAN_IDS = ["personal", "business", "business-multi"] as const;
export type PublicPlanId = (typeof PAID_PLAN_IDS)[number];
export type PublicBilling = "monthly" | "yearly";

export interface PublicPlan {
  id: PublicPlanId;
  paidPlan: PaidPlan;
  name: string;
  shortName: string;
  chooseLabel: string;
  mode: "personal" | "business";
  monthlyCents: number;
  yearlyCents: number;
  tag?: string;
  subline: string;
  bullets: string[];
  featured?: boolean;
}

function usd(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

export const PUBLIC_PLANS: readonly PublicPlan[] = [
  {
    id: "personal",
    paidPlan: "personal_paid",
    name: "Personal",
    shortName: "Personal",
    chooseLabel: "Choose Personal",
    mode: "personal",
    monthlyCents: 499,
    yearlyCents: 4800,
    tag: "MOST COMMON",
    subline: `Automatic bank and card sync (coming soon; 2 accounts included, +${usd(extraPrice("month").amountCents)}/mo or +${usd(extraPrice("year").amountCents)}/yr per extra account).`,
    bullets: [
      "Manual entry plus CSV, Excel, OFX, QFX, and QIF imports",
      "Automatic bank and card sync (coming soon; 2 accounts included, +$1.00/mo or +$12.00/yr per extra account)",
      "Household drift alerts before small leaks compound",
      "Locked bills and full dated version history",
    ],
    featured: true,
  },
  {
    id: "business",
    paidPlan: "business_paid",
    name: "Business Single Entity",
    shortName: "Business",
    chooseLabel: "Choose Business",
    mode: "business",
    monthlyCents: 2900,
    yearlyCents: 27800,
    subline: "One operating company.",
    bullets: [
      "12-month ledger import or guided business setup",
      "Living checkup of sales and overhead against your books",
      "Locked bills and full dated version history",
    ],
  },
  {
    id: "business-multi",
    paidPlan: "business_multi",
    name: "Business Multi-Entity",
    shortName: "Multi-Entity",
    chooseLabel: "Choose Multi-Entity",
    mode: "business",
    monthlyCents: 5900,
    yearlyCents: 56600,
    subline: "Multiple entities or divisions.",
    bullets: [
      "Separate living budgets per entity or division",
      "Consolidated oversight without mixing books",
      "Locked bills and full dated version history",
    ],
  },
];

export function publicPlan(id: string | null | undefined): PublicPlan | null {
  if (!id) return null;
  const key = id.trim().toLowerCase();
  if (key === "personal" || key === "personal_paid") return PUBLIC_PLANS[0]!;
  if (key === "business" || key === "business-single" || key === "business_paid") return PUBLIC_PLANS[1]!;
  if (key === "business-multi" || key === "multi" || key === "business_multi" || key === "multi-entity") {
    return PUBLIC_PLANS[2]!;
  }
  return null;
}

export function publicBilling(raw: string | null | undefined): PublicBilling | null {
  if (!raw) return null;
  const key = raw.trim().toLowerCase();
  if (key === "monthly" || key === "month") return "monthly";
  if (key === "yearly" || key === "year" || key === "annual") return "yearly";
  return null;
}

export function intervalOf(billing: PublicBilling): Interval {
  return billing === "yearly" ? "year" : "month";
}

export function planPriceLabel(plan: PublicPlan, billing: PublicBilling): string {
  return billing === "yearly" ? `${usd(plan.yearlyCents)} / year` : `${usd(plan.monthlyCents)} / month`;
}

export function trialRenewalSentence(plan: PublicPlan, billing: PublicBilling): string {
  const price = planPriceLabel(plan, billing);
  return `After ${TRIAL_PERIOD_DAYS} days, ${plan.name} renews at ${price} unless you cancel. Cancel anytime.`;
}

/** Checkout name for each paid plan. The Pro plugin is not one of the public plans. */
const CHECKOUT_PLAN_NAMES: Record<PaidPlan, string> = {
  personal_paid: "Personal",
  business_paid: "Business Single Entity",
  business_multi: "Business Multi-Entity",
  plugin_pro: "Living Budget for WordPress Pro",
};

export function checkoutSubmitMessage(plan: PaidPlan, interval: Interval): string {
  // The Pro plugin is annual only, so a monthly request still quotes the yearly price.
  const spec = basePrice(plan, interval) ?? basePrice(plan, "year");
  const name = CHECKOUT_PLAN_NAMES[plan] ?? PUBLIC_PLANS.find((p) => p.paidPlan === plan)?.name ?? "Living Budget";
  const cadence = plan === "plugin_pro" ? "site per year" : interval === "year" ? "year" : "month";
  return (
    `Your card is saved today. You will not be charged during the ${TRIAL_PERIOD_DAYS}-day trial. ` +
    `After ${TRIAL_PERIOD_DAYS} days, ${name} renews at ${usd(spec.amountCents)} per ${cadence} unless you cancel. ` +
    `Cancel anytime from Plan and billing.`
  );
}

export function signupHref(plan?: PublicPlanId | null, billing?: PublicBilling | null): string {
  const q = new URLSearchParams();
  if (plan) q.set("plan", plan);
  if (billing) q.set("billing", billing);
  const s = q.toString();
  return s ? `/signup?${s}` : "/signup";
}
