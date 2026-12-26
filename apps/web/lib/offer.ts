// Client-safe public offer copy. Keep trial length, free-tier, and promo switches in
// @livingbudget/connectors so Stripe Checkout reads the same values.

export const TRIAL_PERIOD_DAYS = 30;
export const TRIAL_CTA = "Start 30-day free trial";
export const TRIAL_CARD_NOTE =
  "A card is required to start the trial. You will not be charged today. After 30 days the plan renews at the price you picked unless you cancel. Cancel anytime.";

/** Households can start on Free with no card. A business starts with a paid plan's trial. */
export const FREE_CTA = "Start free";
export const FREE_HREF = "/signup?plan=free";
export const FREE_NOTE =
  "Free for your household, with no card needed. Move to Personal when you want more. Its 30-day free trial needs a card.";
/** For pages that speak to households and businesses at once. */
export const START_NOTE =
  "Households start free, with no card needed. Paid plans start with a 30-day free trial, which needs a card. Cancel anytime.";
export const FREE_POINTS = [
  "Guided setup: your goals, bills, pay, and debts, one step at a time",
  "Your debt-free date",
  "A forecast for this month and next",
  "Manual entry plus CSV, Excel, OFX, QFX, and QIF imports",
  "A budget checkup whenever you run one",
  "Locked bills and full dated version history",
];

export type PublicPlanId = "personal" | "business" | "business-multi";
export type PublicBilling = "monthly" | "yearly";

export interface PublicPlan {
  id: PublicPlanId;
  name: string;
  chooseLabel: string;
  mode: "personal" | "business";
  monthlyCents: number;
  yearlyCents: number;
  tag?: string;
  subline: string;
  bullets: string[];
  featured?: boolean;
}

export const PUBLIC_PLANS: readonly PublicPlan[] = [
  {
    id: "personal",
    name: "Personal",
    chooseLabel: "Choose Personal",
    mode: "personal",
    monthlyCents: 499,
    yearlyCents: 4800,
    tag: "MOST COMMON",
    subline: "",
    bullets: [
      "Everything in Free",
      "Compare debt payoff plans and see a 12-month forecast",
      "Scheduled checkups, alerts, and shared household members",
      "Automatic bank and card sync (coming soon; 2 accounts included, +$1.00/mo or +$12.00/yr per extra account)",
    ],
    featured: true,
  },
  {
    id: "business",
    name: "Business Single Entity",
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
    name: "Business Multi-Entity",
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

export function planPriceLabel(plan: PublicPlan, billing: PublicBilling): string {
  return billing === "yearly"
    ? `$${(plan.yearlyCents / 100).toFixed(2)} / year`
    : `$${(plan.monthlyCents / 100).toFixed(2)} / month`;
}

export function yearlySavingsCents(plan: PublicPlan): number {
  return plan.monthlyCents * 12 - plan.yearlyCents;
}

export function yearlySavingsLabel(plan: PublicPlan): string {
  return `Save $${(yearlySavingsCents(plan) / 100).toFixed(2)} when paying for the year`;
}

export function trialRenewalSentence(plan: PublicPlan, billing: PublicBilling): string {
  return `After ${TRIAL_PERIOD_DAYS} days, ${plan.name} renews at ${planPriceLabel(plan, billing)} unless you cancel. Cancel anytime.`;
}

export function signupHref(plan?: PublicPlanId | null, billing?: PublicBilling | null): string {
  const q = new URLSearchParams();
  if (plan) q.set("plan", plan);
  if (billing) q.set("billing", billing);
  const s = q.toString();
  return s ? `/signup?${s}` : "/signup";
}

export { BUSINESS_DEMO, PERSONAL_DEMO, SNIPPETS, videosFor, type Audience, type LandingVideo } from "./videos";
