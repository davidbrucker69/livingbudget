import type { Tx } from "@livingbudget/db";
import {
  addMonths,
  business,
  monthOf,
  monthShare,
  runForecast,
  runPayoff,
  timedFlow,
  type ForecastDebt,
  type ForecastFlow,
  type ForecastLine,
  type ForecastMonth,
  type ForecastSaving,
  type Frequency,
  type Month,
  type PayoffOrder,
} from "@livingbudget/engine";
import { Fraction, roundHalfUp } from "@livingbudget/money";
import { requireEdit, requireFeature, type Caller } from "./access.js";
import { audit } from "./audit.js";
import { debtPlan, listDebts, payoffStart, type DebtRow } from "./debts.js";
import { badInput } from "./errors.js";
import { cashOnHand, FORECAST_MONTHS, FREE_FORECAST_MONTHS, listPlannedChanges, setCashOnHand, type PlannedChange } from "./forecast.js";
import { listGoals } from "./goals.js";
import { checkAmount, monthlyEquivalent } from "./plans.js";

// A business plan in figures, the profit it makes, and when its cash moves. The setup reads it
// from the answers so far and the forecast from the saved plan, through the same functions, so
// what a person sees before they finish is what they get after.

export const TAX_FREQUENCIES = ["federal", "monthly", "quarterly", "yearly"] as const;
export type TaxFrequency = (typeof TAX_FREQUENCIES)[number];
/** Days a customer or a vendor bill can take. */
export const PAY_DAYS = [0, 7, 15, 30, 45, 60, 90] as const;
export const PAYROLL_FREQUENCIES = ["weekly", "biweekly", "semimonthly", "monthly"] as const;

const PER_YEAR: Record<Frequency, bigint> = { weekly: 52n, biweekly: 26n, semimonthly: 24n, monthly: 12n, quarterly: 4n, yearly: 1n };
export const paymentsPerYear = (f: Frequency): bigint => PER_YEAR[f];
/** One payment of a yearly amount, rounded half up once. */
export const paymentOf = (yearCents: bigint, f: Frequency): bigint => roundHalfUp(new Fraction(yearCents, PER_YEAR[f]), 1n);
/** A year as a monthly average, rounded half up once. */
export const monthlyOf = (yearCents: bigint): bigint => roundHalfUp(new Fraction(yearCents, 12n), 1n);
/** Default chosen here: individual and pass-through estimated taxes, on the usual federal due dates. */
const FEDERAL_DATES = ["01-15", "04-15", "06-15", "09-15"] as const;

export interface Timing {
  frequency: Frequency | null;
  /** Null: spread evenly over the year. */
  nextOn: string | null;
}
export interface BusinessNumbers {
  divisions: { name: string; salesCents: bigint; materialsCents: bigint; subsCents: bigint }[];
  adjustmentCents: bigint;
  equipmentCents: bigint;
  rentalsCents: bigint;
  crew: business.LaborLine[];
  /** Payroll taxes and insurance on top of wages, a percent as text, or null. */
  burdenPercent: string | null;
  overhead: ({ key: string; name: string; kind: business.OverheadKind; yearCents: bigint; flexible: boolean } & Timing)[];
  owner: { yearCents: bigint; onPayroll: boolean } & Timing;
  tax: { cents: bigint; frequency: TaxFrequency | null; nextOn: string | null };
  weights: bigint[] | null;
  customerDays: number;
  vendorDays: number;
  receivableCents: bigint;
  payableCents: bigint;
  owedOn: string;
  crewFollowsSales: boolean;
  payroll: Timing;
}

export interface BusinessTotals {
  salesCents: bigint;
  /** Materials, subcontractors, job equipment and rentals. */
  jobCostsCents: bigint;
  /** Pay for the people who do the work, with payroll taxes and insurance. */
  crewCents: bigint;
  /** Overhead without the owner's pay; office wages carry their payroll taxes and insurance. */
  overheadCents: bigint;
  ownerCents: bigint;
  /** What is left after every cost and the owner's pay, before income taxes and loan payments. */
  profitCents: bigint;
  /** Profit as a share of sales, like "8.4", or null without sales. */
  marginPercent: string | null;
  taxCents: bigint;
  /** Each overhead line with payroll taxes and insurance on wages. */
  lines: ({ key: string; name: string; yearCents: bigint; flexible: boolean } & Timing)[];
}

const total = (xs: readonly bigint[]) => xs.reduce((a, b) => a + b, 0n);

/**
 * The year in totals. Default chosen here: the owner's pay carries payroll taxes and insurance
 * only when the owner is on payroll; an owner who takes draws has none withheld.
 */
export function businessTotals(n: BusinessNumbers): BusinessTotals {
  const burden = n.burdenPercent ? business.percentRatio(n.burdenPercent) : null;
  const loaded = (c: bigint) => (burden ? business.timesOnePlus(c, burden) : c);
  const salesCents = total(n.divisions.map((d) => d.salesCents)) + n.adjustmentCents;
  const jobCostsCents = total(n.divisions.map((d) => d.materialsCents + d.subsCents)) + n.equipmentCents + n.rentalsCents;
  const crewCents = business.fieldPayroll(n.crew, null, burden ? { kind: "estimate", percent: burden } : null).fieldPayrollCents;
  const lines = n.overhead.map((o) => ({ key: o.key, name: o.name, yearCents: o.kind === "wage" ? loaded(o.yearCents) : o.yearCents, flexible: o.flexible, frequency: o.frequency, nextOn: o.nextOn }));
  const overheadCents = total(lines.map((l) => l.yearCents));
  const ownerCents = n.owner.onPayroll ? loaded(n.owner.yearCents) : n.owner.yearCents;
  const profitCents = salesCents - jobCostsCents - crewCents - overheadCents - ownerCents;
  const taxCents = n.tax.frequency ? n.tax.cents * (n.tax.frequency === "federal" ? 4n : PER_YEAR[n.tax.frequency]) : 0n;
  return {
    salesCents,
    jobCostsCents,
    crewCents,
    overheadCents,
    ownerCents,
    profitCents,
    marginPercent: salesCents > 0n ? business.ratioPercentText({ n: profitCents, d: salesCents }) : null,
    taxCents,
    lines,
  };
}

/** The spending lines and timed flows of one plan, for the forecast. */
function cashOf(n: BusinessNumbers, today: string, months: readonly Month[]): { spending: ForecastLine[]; flows: ForecastFlow[] } {
  const t = businessTotals(n);
  const end = `${addMonths(months.at(-1)!, 1)}-01`;
  const line = (name: string, group: string, yearCents: bigint, when: Timing): ForecastLine => {
    if (!when.frequency || !when.nextOn) return { name, group, plannedCents: months.map((m) => monthShare(yearCents, null, Number(m.slice(5, 7)))), dated: [] };
    const amountCents = paymentOf(yearCents, when.frequency);
    const monthlyCents = monthlyEquivalent(amountCents, when.frequency);
    return { name, group, plannedCents: months.map(() => monthlyCents), dated: amountCents > 0n ? [{ name, amountCents, monthlyCents, frequency: when.frequency, startsOn: when.nextOn }] : [] };
  };
  const spending = [...t.lines.map((l) => line(l.name, "overhead", l.yearCents, l)), line("Your pay", "owner", t.ownerCents, n.owner)];
  if (n.tax.frequency === "federal") {
    for (const d of FEDERAL_DATES) spending.push({ name: "Income taxes", group: "tax", plannedCents: months.map(() => 0n), dated: [{ name: "Income taxes", amountCents: n.tax.cents, monthlyCents: 0n, frequency: "yearly", startsOn: `${today.slice(0, 4)}-${d}` }] });
  } else if (n.tax.frequency) spending.push(line("Income taxes", "tax", t.taxCents, { frequency: n.tax.frequency, nextOn: n.tax.nextOn }));

  const timed = (yearCents: bigint, days: number, owedCents: bigint) => timedFlow({ yearCents, weights: n.weights, days, owedCents, owedOn: n.owedOn }, today, end);
  const flows: ForecastFlow[] = [
    { name: "Customers", on: timed(t.salesCents, n.customerDays, n.receivableCents) },
    { name: "Job costs", group: "jobs", out: true, on: timed(t.jobCostsCents, n.vendorDays, n.payableCents) },
  ];
  // Crew pay moves with the work when hours follow the busy months; otherwise it is a steady payroll.
  if (n.crewFollowsSales && n.weights) flows.push({ name: "Payroll", group: "payroll", out: true, on: timed(t.crewCents, 0, 0n) });
  else spending.push(line("Payroll", "payroll", t.crewCents, n.payroll));
  return { spending, flows };
}

export interface BusinessForecastInput {
  plans: readonly BusinessNumbers[];
  cashCents: bigint;
  goals: readonly { name: string; monthlyCents: bigint; remainingCents: bigint | null }[];
  debts: readonly (ForecastDebt & { rateMilliPct: number })[];
  order: PayoffOrder;
  extraCents: bigint;
  changes: readonly PlannedChange[] | readonly Omit<PlannedChange, "id">[];
}

/** Cash month by month. `nothingChanges` leaves out goals and extra debt payments. */
export function businessForecast(f: BusinessForecastInput, today: string, ahead: number, nothingChanges = false): ForecastMonth[] {
  const months = Array.from({ length: ahead + 1 }, (_, i) => addMonths(monthOf(today), i));
  const parts = f.plans.map((p) => cashOf(p, today, months));
  const savings: ForecastSaving[] = nothingChanges ? [] : f.goals.map((g) => ({ name: g.name, plannedCents: months.map(() => g.monthlyCents), remainingCents: g.remainingCents }));
  const payoff = runPayoff({ debts: [...f.debts], order: f.order, extraCents: nothingChanges ? 0n : f.extraCents, startMonth: payoffStart(today), ...(nothingChanges ? { rollOver: false } : {}) });
  return runForecast({
    today,
    months: ahead,
    startCashCents: f.cashCents,
    income: [],
    spending: parts.flatMap((p) => p.spending),
    flows: parts.flatMap((p) => p.flows),
    savings,
    debts: f.debts,
    payoff,
    changes: f.changes,
  });
}

/** The lowest cash in a forecast, and when. */
export function lowPoint(rows: readonly ForecastMonth[]): { cents: bigint; on: string } {
  const low = rows.reduce((a, b) => (b.lowCents < a.lowCents ? b : a));
  return { cents: low.lowCents, on: low.lowOn };
}

/** The next shorter wait for customers to pay, for "what if they paid sooner". Null when they pay right away. */
export const soonerThan = (days: number): number | null => [...PAY_DAYS].reverse().find((d) => d < days) ?? null;

/** A saved business plan in figures, or null when it was not made with the setup. */
export async function businessNumbers(tx: Tx, budgetId: string): Promise<BusinessNumbers | null> {
  const [w] = await tx`SELECT month_weights::text[] AS weights, customer_days, vendor_days, receivable_cents, payable_cents, to_char(owed_on, 'YYYY-MM-DD') AS owed_on,
      crew_follows_sales, payroll_frequency, to_char(payroll_next_on, 'YYYY-MM-DD') AS payroll_next, owner_on_payroll, tax_cents, tax_frequency, to_char(tax_next_on, 'YYYY-MM-DD') AS tax_next
    FROM business_cash_plans WHERE budget_id = ${budgetId}`;
  if (!w) return null;
  const divisions = await tx`SELECT name, forecast_sales_cents, materials_cents, subs_cents FROM budget_divisions WHERE budget_id = ${budgetId} AND active ORDER BY position, id`;
  const [i] = await tx`SELECT pricing_adjustment_cents, job_equipment_cents, rentals_cents, burden_estimate_percent::text AS burden FROM business_budget_inputs WHERE budget_id = ${budgetId}`;
  const crew = await tx`SELECT pay_type, headcount, hours_per_person, wage_cents, salary_cents FROM budget_labor_lines WHERE budget_id = ${budgetId} AND active ORDER BY position, id`;
  const lines = await tx`SELECT id, name, kind, amount_cents, owner_pay, flexible, pay_frequency, to_char(next_on, 'YYYY-MM-DD') AS next_on
    FROM budget_overhead_lines WHERE budget_id = ${budgetId} AND active ORDER BY position, id`;
  const c = (v: unknown) => (v as bigint | null) ?? 0n;
  const owner = lines.find((l) => l.owner_pay);
  const timing = (l: Record<string, unknown> | undefined): Timing => ({ frequency: (l?.pay_frequency as Frequency | null) ?? null, nextOn: (l?.next_on as string | null) ?? null });
  return {
    divisions: divisions.map((d) => ({ name: d.name as string, salesCents: c(d.forecast_sales_cents), materialsCents: c(d.materials_cents), subsCents: c(d.subs_cents) })),
    adjustmentCents: c(i?.pricing_adjustment_cents),
    equipmentCents: c(i?.job_equipment_cents),
    rentalsCents: c(i?.rentals_cents),
    crew: crew.map((l) => ({ payType: l.pay_type as "hourly" | "salary", headcount: Number(l.headcount), hoursPerPerson: Number(l.hours_per_person), overtimeHoursPerPerson: 0, wageCents: (l.wage_cents as bigint | null) ?? null, salaryCents: (l.salary_cents as bigint | null) ?? null, bonusCents: 0n })),
    burdenPercent: (i?.burden as string | null) ?? null,
    overhead: lines.filter((l) => !l.owner_pay).map((l) => ({ key: l.id as string, name: l.name as string, kind: l.kind as business.OverheadKind, yearCents: l.amount_cents as bigint, flexible: l.flexible as boolean, ...timing(l) })),
    owner: { yearCents: c(owner?.amount_cents), onPayroll: w.owner_on_payroll as boolean, ...timing(owner) },
    tax: { cents: w.tax_cents as bigint, frequency: (w.tax_frequency as TaxFrequency | null) ?? null, nextOn: (w.tax_next as string | null) ?? null },
    weights: w.weights ? (w.weights as string[]).map(BigInt) : null,
    customerDays: Number(w.customer_days),
    vendorDays: Number(w.vendor_days),
    receivableCents: w.receivable_cents as bigint,
    payableCents: w.payable_cents as bigint,
    owedOn: w.owed_on as string,
    crewFollowsSales: w.crew_follows_sales as boolean,
    payroll: { frequency: (w.payroll_frequency as Frequency | null) ?? null, nextOn: (w.payroll_next as string | null) ?? null },
  };
}

/** Each company's latest plan made with the setup. */
export async function businessCashPlans(tx: Tx): Promise<{ budgetId: string; company: string }[]> {
  const rows = await tx`SELECT DISTINCT ON (b.entity_id) b.id, e.name FROM budgets b JOIN business_cash_plans p ON p.budget_id = b.id JOIN legal_entities e ON e.id = b.entity_id
    WHERE b.mode = 'business' AND b.status = 'active' AND e.active ORDER BY b.entity_id, b.budget_year DESC, b.activated_at DESC`;
  return rows.map((r) => ({ budgetId: r.id as string, company: r.name as string })).sort((a, b) => (a.company < b.company ? -1 : 1));
}

export interface BusinessForecastView {
  /** 12 months and both sides; without the feature, this month and next. */
  full: boolean;
  companies: { budgetId: string; company: string }[];
  cash: { amountCents: bigint; on: string } | null;
  plan: ForecastMonth[];
  asIs: ForecastMonth[];
  low: { cents: bigint; on: string } | null;
  /** For one company: how long customers take, and what is owed each way. Null with several. */
  timing: { customerDays: number; receivableCents: bigint; payableCents: bigint; owedOn: string } | null;
  /** The low point if customers paid sooner than they do in this view. */
  sooner: { days: number; lowCents: bigint; on: string } | null;
  extraCents: bigint;
  debts: DebtRow[];
  payoffMonth: Month | null;
  changes: PlannedChange[];
}

/**
 * The cash forecast for a business. Defaults chosen here: a company's latest plan is used for
 * every month ahead, and several companies are added together, since cash, debts, goals and
 * changes are kept for the whole account.
 */
export async function businessForecastView(tx: Tx, c: Caller, today: string, attempt: { extraCents?: bigint; customerDays?: number } = {}): Promise<BusinessForecastView> {
  requireFeature(c, "business_budget");
  const full = c.features.has("payoff_forecast");
  const trying = attempt.extraCents !== undefined || attempt.customerDays !== undefined;
  if (trying) requireFeature(c, "payoff_forecast");
  if (attempt.extraCents !== undefined) checkAmount(attempt.extraCents);
  if (attempt.customerDays !== undefined && !(PAY_DAYS as readonly number[]).includes(attempt.customerDays)) throw badInput("Pick how long customers take to pay.");
  const companies = await businessCashPlans(tx);
  const saved: BusinessNumbers[] = [];
  for (const x of companies) saved.push((await businessNumbers(tx, x.budgetId))!);
  const one = saved.length === 1 ? saved[0]! : null;
  const plans = one && attempt.customerDays !== undefined ? [{ ...one, customerDays: attempt.customerDays }] : saved;
  const cash = await cashOnHand(tx);
  const debts = await listDebts(tx);
  const payoff = await debtPlan(tx);
  const changes = await listPlannedChanges(tx);
  const input: BusinessForecastInput = {
    plans,
    cashCents: cash?.amountCents ?? 0n,
    goals: (await listGoals(tx, today)).filter((g) => g.status === "active").map((g) => ({ name: g.name, monthlyCents: g.schedule?.amountCents ?? 0n, remainingCents: g.pace.remainingCents })),
    debts,
    order: payoff?.order ?? "smallest",
    extraCents: attempt.extraCents ?? payoff?.extraCents ?? 0n,
    changes,
  };
  const ahead = full ? FORECAST_MONTHS : FREE_FORECAST_MONTHS;
  const plan = companies.length ? businessForecast(input, today, ahead) : [];
  const days = one && full ? soonerThan(plans[0]!.customerDays) : null;
  const sooner = days === null ? null : lowPoint(businessForecast({ ...input, plans: [{ ...plans[0]!, customerDays: days }] }, today, ahead));
  return {
    full,
    companies,
    cash,
    plan,
    asIs: full && companies.length ? businessForecast(input, today, ahead, true) : [],
    low: plan.length ? lowPoint(plan) : null,
    timing: one ? { customerDays: plans[0]!.customerDays, receivableCents: one.receivableCents, payableCents: one.payableCents, owedOn: one.owedOn } : null,
    sooner: sooner ? { days: days!, lowCents: sooner.cents, on: sooner.on } : null,
    extraCents: input.extraCents,
    debts,
    payoffMonth: debts.length ? runPayoff({ debts, order: input.order, extraCents: input.extraCents, startMonth: payoffStart(today) }).payoffMonth : null,
    changes,
  };
}

/** Today's cash and, for one company, what customers owe it and what it owes vendors, dated today together. */
export async function setBusinessCash(tx: Tx, c: Caller, v: { cashCents: bigint; receivableCents?: bigint; payableCents?: bigint }, today: string): Promise<void> {
  requireEdit(c);
  await setCashOnHand(tx, c, v.cashCents, today);
  if (v.receivableCents === undefined && v.payableCents === undefined) return;
  // Both are dated today, so an old figure is never carried forward as if it were still owed.
  if (v.receivableCents === undefined || v.payableCents === undefined) throw badInput("Enter both what customers owe you and what you owe vendors, or leave both blank.");
  const plans = await businessCashPlans(tx);
  if (plans.length !== 1) return;
  const id = plans[0]!.budgetId;
  const before = (await businessNumbers(tx, id))!;
  const now = { receivable: v.receivableCents, payable: v.payableCents };
  checkAmount(now.receivable);
  checkAmount(now.payable);
  await tx`UPDATE business_cash_plans SET receivable_cents = ${now.receivable}, payable_cents = ${now.payable}, owed_on = ${today}, updated_by = ${c.userId} WHERE budget_id = ${id}`;
  await audit(tx, c, "business.owed", { type: "budget", id }, { receivable: before.receivableCents, payable: before.payableCents, on: before.owedOn }, { ...now, on: today });
}
