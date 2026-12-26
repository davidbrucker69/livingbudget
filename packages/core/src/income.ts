import { Fraction, largestRemainderSplit, roundHalfUp } from "@livingbudget/money";
import { PRICES, type Interval, type PaidPlan, type Stripe } from "@livingbudget/connectors";
import type { Sql } from "@livingbudget/db";
import type { AdminCtx } from "./admin.js";
import { badInput } from "./errors.js";

// Living Budget's own income, for the dials on the admin Overview (migration 0031). The
// scheduler reads Stripe's balance transactions, so money, refunds and fees are what Stripe
// says they are. Monthly income is worked out from the plan prices: whole years added up,
// divided by twelve, and rounded once.

interface BalanceTransaction {
  id: string;
  amount: number;
  fee: number;
  currency: string;
  created: number;
  reporting_category: string;
  source: { customer?: string | { id: string } | null } | string | null;
}

/** Stripe's reporting categories that are income, money given back, or Stripe's own fees. The rest (payouts) move money, they do not earn it. */
const KIND: Record<string, "charge" | "refund" | "fee"> = {
  charge: "charge",
  refund: "refund",
  refund_failure: "refund",
  charge_failure: "refund",
  partial_capture_reversal: "refund",
  dispute: "refund",
  dispute_reversal: "refund",
  fee: "fee",
};

/** Read again this far back each time, so a charge that came before its webhook still finds its subscription. */
const OVERLAP_SECONDS = 3 * 86_400;
const MAX_PAGES = 500;

/** One year of a plan (or one extra account), in cents. */
const yearly = (cents: number, interval: Interval) => cents * (interval === "month" ? 12 : 1);
const YEAR_PRICES = Object.fromEntries(PRICES.map((p) => [`${p.extra ? "extra" : p.plan}:${p.interval}`, yearly(p.amountCents, p.interval)]));

/** Read new money movements from Stripe, then bring trials and paying customers up to date. */
export async function syncIncome(sql: Sql, stripe: Stripe, now = new Date()): Promise<{ read: number }> {
  try {
    const [s] = await sql`SELECT lb_income_last_ok() AS at`;
    const from = s?.at ? Math.floor(new Date(s.at as Date).getTime() / 1000) - OVERLAP_SECONDS : 0;
    let read = 0;
    let after: string | undefined;
    for (let page = 0; ; page++) {
      if (page === MAX_PAGES) throw new Error("too many Stripe pages");
      const r = await stripe.request<{ data: BalanceTransaction[]; has_more: boolean }>("GET", "/v1/balance_transactions", {
        limit: 100,
        created: { gte: from },
        "expand[]": "data.source",
        starting_after: after,
      });
      for (const b of r.data) {
        const kind = KIND[b.reporting_category];
        if (!kind || b.currency !== "usd") continue;
        const c = typeof b.source === "object" ? b.source?.customer : null;
        const customer = typeof c === "string" ? c : (c?.id ?? null);
        await sql`SELECT lb_income_payment_record(${b.id}, ${kind}, ${b.amount}, ${b.fee}, ${new Date(b.created * 1000)}, ${customer})`;
        read++;
      }
      after = r.data.at(-1)?.id;
      if (!r.has_more || !after) break;
    }
    await sql`SELECT lb_income_apply(${sql.json(YEAR_PRICES)}, ${now})`;
    await sql`SELECT lb_income_sync_note(${now}, ${null})`;
    return { read };
  } catch (e) {
    await sql`SELECT lb_income_sync_note(${now}, ${(e as Error).message || "error"})`;
    throw e;
  }
}

export type IncomePlan = PaidPlan | "extra" | "other";
export type AdminGoal = "monthly_income" | "signups";

export interface AdminIncome {
  updatedAt: Date | null;
  error: string | null;
  /** This month in Central Time, YYYY-MM. */
  month: string;
  monthly: {
    cents: bigint;
    goalCents: bigint | null;
    customers: number;
    plans: { plan: IncomePlan; customers: number; payMonthly: number; payYearly: number; cents: bigint }[];
    /** Six months, oldest first, ending with this one. */
    months: { month: string; cents: bigint }[];
    changes: Record<"started" | "changed" | "stopped", { n: number; cents: bigint }>;
    changeCents: bigint;
  };
  collected: {
    cents: bigint;
    payments: number;
    plans: { plan: IncomePlan; payments: number; cents: bigint }[];
    refunds: { n: number; cents: bigint };
    feeCents: bigint;
    keptCents: bigint;
    toCome: { n: number; cents: bigint };
    failed: { email: string | null; userId: string | null; customer: string | null; plan: PaidPlan; cents: bigint }[];
    failedCents: bigint;
    /** Collected plus still due. */
    dueCents: bigint;
  };
  trials: {
    stayed: number;
    ended: number;
    onTrial: number;
    plans: { plan: PaidPlan; people: number; canceling: number; cents: bigint }[];
    worthCents: bigint;
    canceling: number;
    ending: { email: string | null; userId: string | null; plan: PaidPlan; ends: Date; canceling: boolean }[];
  };
  signups: {
    total: number;
    goal: number | null;
    confirmed: number;
    madeBudget: number;
    startedTrial: number;
    weeks: { from: string; n: number }[];
    kinds: { kind: "personal" | "business" | "none"; n: number; onTrial: number }[];
    newest: { email: string; userId: string; at: Date }[];
  };
}

interface Group {
  plan: PaidPlan;
  every: Interval;
  n: number;
  extra_qty: number;
  sites: number;
}

const PLAN_ORDER: PaidPlan[] = ["personal_paid", "business_paid", "business_multi", "plugin_pro"];

/** The price of one billing period for a group of subscriptions. */
function periodCents(g: { plan: PaidPlan; every: Interval; n: number; extra_qty: number; sites: number }): bigint {
  const price = (extra: boolean) => PRICES.find((p) => p.plan === (extra ? "personal_paid" : g.plan) && p.interval === g.every && p.extra === extra)?.amountCents ?? 0;
  return BigInt(price(false) * (g.plan === "plugin_pro" ? g.sites : g.n) + (g.extra_qty ? price(true) * g.extra_qty : 0));
}
const annualOf = (g: Group) => periodCents(g) * (g.every === "month" ? 12n : 1n);

const twelfth = (annual: bigint) => roundHalfUp(Fraction.of(annual).div(12n));
const sum = (xs: readonly bigint[]) => xs.reduce((a, b) => a + b, 0n);
/** Monthly amounts for the rows of a table, rounded so they add up to the rounded total. */
function monthlyRows(annuals: bigint[]): bigint[] {
  return largestRemainderSplit(twelfth(sum(annuals)), annuals) ?? annuals.map(() => 0n);
}

/** Everything behind the dials. */
export async function adminIncome(a: AdminCtx, now = new Date()): Promise<AdminIncome> {
  const [row] = await a.sql`SELECT lb_admin_income(${a.adminHash}, ${now}) AS r`;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const r = row!.r as any;
  const big = (v: unknown) => BigInt((v as number | string | null) ?? 0);

  const paying = r.paying as { plan: PaidPlan; every: Interval; n: number; base: number; extra: number; extra_qty: number }[];
  const count = (plan: PaidPlan, every?: Interval) => paying.filter((p) => p.plan === plan && (!every || p.every === every)).reduce((x, p) => x + p.n, 0);
  const extras = (every?: Interval) => paying.filter((p) => !every || p.every === every).reduce((x, p) => x + p.extra_qty, 0);
  const planRows = PLAN_ORDER.flatMap((plan) => {
    const own = { plan: plan as IncomePlan, customers: count(plan), payMonthly: count(plan, "month"), payYearly: count(plan, "year"), annual: sum(paying.filter((p) => p.plan === plan).map((p) => big(p.base))) };
    if (plan !== "personal_paid") return [own];
    // For extra accounts the counts are accounts, not people.
    return [own, { plan: "extra" as IncomePlan, customers: extras(), payMonthly: extras("month"), payYearly: extras("year"), annual: sum(paying.map((p) => big(p.extra))) }];
  });
  const planCents = monthlyRows(planRows.map((p) => p.annual));
  const months = (r.months as { month: string; annual: number }[]).map((m) => ({ month: m.month, cents: twelfth(big(m.annual)) }));
  const changeCents = months.at(-1)!.cents - months.at(-2)!.cents;
  const change = (k: string) => ({ n: Number(r.changes[k]?.n ?? 0), cents: twelfth(big(r.changes[k]?.annual)) });
  const changes = { started: change("started"), changed: change("changed"), stopped: change("stopped") };
  // Rounding each row can leave a cent: it goes on the largest row, so the rows add up.
  const abs = (c: bigint) => (c < 0n ? -c : c);
  const largest = Object.values(changes).reduce((x, y) => (abs(y.cents) > abs(x.cents) ? y : x));
  largest.cents += changeCents - sum(Object.values(changes).map((c) => c.cents));

  const charges = (r.charges as { plan: PaidPlan | null; n: number; cents: number }[]).map((c) => ({ plan: (c.plan ?? "other") as IncomePlan, payments: c.n, cents: big(c.cents) }));
  const collected = sum(charges.map((c) => c.cents));
  const failed = (r.failed as (Omit<Group, "n"> & { user_id: string | null; email: string | null; customer: string | null })[]).map((f) => ({
    email: f.email, userId: f.user_id, customer: f.customer, plan: f.plan, cents: periodCents({ ...f, n: 1 }),
  }));
  const failedCents = sum(failed.map((f) => f.cents));
  const due = r.due as Group[];
  const toCome = { n: due.reduce((x, d) => x + d.n, 0), cents: sum(due.map(periodCents)) };
  const refunds = { n: Number(r.refunds.n), cents: big(r.refunds.cents) };
  const feeCents = big(r.fees);

  const on = r.on_trial as (Group & { canceling: number })[];
  const trialPlans = PLAN_ORDER.map((plan) => ({ plan, rows: on.filter((t) => t.plan === plan) })).filter((p) => p.rows.length);
  const trialCents = monthlyRows(trialPlans.map((p) => sum(p.rows.map(annualOf))));
  const s = r.signups;
  return {
    updatedAt: r.sync.ok ? new Date(r.sync.ok) : null,
    error: r.sync.error ?? null,
    month: months.at(-1)!.month,
    monthly: {
      cents: sum(planCents),
      goalCents: r.goals.monthly_income ? big(r.goals.monthly_income) : null,
      customers: paying.reduce((x, p) => x + p.n, 0),
      plans: planRows.map(({ annual: _, ...p }, i) => ({ ...p, cents: planCents[i]! })),
      months,
      changes,
      changeCents,
    },
    collected: {
      cents: collected,
      payments: charges.reduce((x, c) => x + c.payments, 0),
      plans: [...PLAN_ORDER, "other" as const].flatMap((p) => charges.filter((c) => c.plan === p)),
      refunds,
      feeCents,
      keptCents: collected + refunds.cents + feeCents,
      toCome,
      failed,
      failedCents,
      dueCents: collected + toCome.cents + failedCents,
    },
    trials: {
      stayed: Number(r.trial_ends.stayed),
      ended: Number(r.trial_ends.stayed) + Number(r.trial_ends.left),
      onTrial: on.reduce((x, t) => x + t.n, 0),
      plans: trialPlans.map((p, i) => ({ plan: p.plan, people: p.rows.reduce((x, t) => x + t.n, 0), canceling: p.rows.reduce((x, t) => x + t.canceling, 0), cents: trialCents[i]! })),
      worthCents: sum(trialCents),
      canceling: on.reduce((x, t) => x + t.canceling, 0),
      ending: (r.ending as { email: string | null; user_id: string | null; plan: PaidPlan; ends: string; canceling: boolean }[]).map((e) => ({ email: e.email, userId: e.user_id, plan: e.plan, ends: new Date(e.ends), canceling: e.canceling })),
    },
    signups: {
      total: s.total,
      goal: r.goals.signups ? Number(r.goals.signups) : null,
      confirmed: s.confirmed,
      madeBudget: s.made,
      startedTrial: s.trial,
      weeks: s.weeks,
      kinds: (["personal", "business", "none"] as const).filter((k) => k !== "none" || s.kinds.none).map((kind) => ({ kind, n: s.kinds[kind]?.n ?? 0, onTrial: s.kinds[kind]?.on_trial ?? 0 })),
      newest: (s.newest as { email: string; user_id: string; at: string }[]).map((n) => ({ email: n.email, userId: n.user_id, at: new Date(n.at) })),
    },
  };
}

/** Set a goal from what the admin typed: dollars for monthly income, people for signups. Blank clears it. */
export async function setAdminGoal(a: AdminCtx, key: AdminGoal, typed: string): Promise<void> {
  const t = typed.replace(/[$,\s]/g, "");
  let value: number | null = null;
  if (t) {
    const m = (key === "signups" ? /^(\d{1,7})$/ : /^(\d{1,8})(?:\.(\d{1,2}))?$/).exec(t);
    if (!m) throw badInput(key === "signups" ? "Type a whole number of people, such as 60." : "Type an amount, such as 500.00.");
    value = key === "signups" ? Number(m[1]) : Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0"));
    if (value === 0) value = null;
  }
  await a.sql`SELECT lb_admin_goal_set(${a.adminHash}, ${key}, ${value})`;
}
