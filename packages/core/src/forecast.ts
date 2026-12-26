import type { Tx } from "@livingbudget/db";
import {
  addMonths,
  monthOf,
  runForecast,
  runPayoff,
  type DatedAmount,
  type ForecastChange,
  type ForecastInput,
  type ForecastLine,
  type ForecastMonth,
  type Frequency,
  type Month,
  type PayoffOrder,
} from "@livingbudget/engine";
import { requireEdit, requireFeature, type Caller } from "./access.js";
import { audit } from "./audit.js";
import { listBills } from "./bills.js";
import { debtPlan, listDebts, payoffStart } from "./debts.js";
import { badInput } from "./errors.js";
import { listGoals } from "./goals.js";
import { budgetMonths, checkAmount, loadBudget, monthlyEquivalent, personalFigures, type BudgetRow, type Figures } from "./plans.js";

// The forecast: the plan, bills, pay, debts, goals and dated changes ahead, run forward by the
// engine. It is an estimate from the person's own entries; nothing here changes the plan.

export const FORECAST_MONTHS = 12;
/** Full months ahead on Free: enough to see whether cash lasts through next month. */
export const FREE_FORECAST_MONTHS = 1;

export interface IncomeSource {
  id: string;
  categoryId: string;
  name: string;
  amountCents: bigint;
  frequency: Frequency;
  nextOn: string | null;
  varies: boolean;
  usualCents: bigint | null;
  bestCents: bigint | null;
}

export async function listIncomeSources(tx: Tx): Promise<IncomeSource[]> {
  const rows = await tx`SELECT id, category_id, name, amount_cents, frequency, to_char(next_on, 'YYYY-MM-DD') AS next_on, varies, usual_cents, best_cents
    FROM income_sources WHERE active ORDER BY created_at, id`;
  return rows.map((r) => ({
    id: r.id as string,
    categoryId: r.category_id as string,
    name: r.name as string,
    amountCents: r.amount_cents as bigint,
    frequency: r.frequency as Frequency,
    nextOn: (r.next_on as string | null) ?? null,
    varies: r.varies as boolean,
    usualCents: (r.usual_cents as bigint | null) ?? null,
    bestCents: (r.best_cents as bigint | null) ?? null,
  }));
}

export interface PlannedChange extends ForecastChange {
  id: string;
}

export async function listPlannedChanges(tx: Tx): Promise<PlannedChange[]> {
  const rows = await tx`SELECT id, name, amount_cents, to_char(starts_on, 'YYYY-MM-DD') AS s, to_char(ends_on, 'YYYY-MM-DD') AS e, once
    FROM planned_changes WHERE active ORDER BY starts_on, name, id`;
  return rows.map((r) => ({ id: r.id as string, name: r.name as string, amountCents: r.amount_cents as bigint, startsOn: r.s as string, endsOn: (r.e as string | null) ?? null, once: r.once as boolean }));
}

export interface ChangeFields {
  name: string;
  /** Money in is positive, money out negative. */
  amountCents: bigint;
  startsOn: string;
  endsOn?: string | null;
  once: boolean;
}

const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));

export function cleanChange(v: ChangeFields): ChangeFields & { endsOn: string | null } {
  const name = v.name.trim();
  if (name.length < 1 || name.length > 60) throw badInput("Give each change a name of 1 to 60 characters.");
  if (v.amountCents === 0n) throw badInput(`Enter an amount for ${name}.`);
  checkAmount(v.amountCents < 0n ? -v.amountCents : v.amountCents);
  if (!isDate(v.startsOn)) throw badInput(`Pick when ${name} starts.`);
  const endsOn = v.once || !v.endsOn ? null : v.endsOn;
  if (endsOn && (!isDate(endsOn) || endsOn < v.startsOn)) throw badInput(`The last date for ${name} must be after it starts.`);
  return { name, amountCents: v.amountCents, startsOn: v.startsOn, endsOn, once: v.once };
}

export async function addPlannedChange(tx: Tx, c: Caller, input: ChangeFields): Promise<string> {
  requireEdit(c);
  const v = cleanChange(input);
  const [r] = await tx`INSERT INTO planned_changes (tenant_id, name, amount_cents, starts_on, ends_on, once, created_by)
    VALUES (${c.tenantId}, ${v.name}, ${v.amountCents}, ${v.startsOn}, ${v.endsOn}, ${v.once}, ${c.userId}) RETURNING id`;
  await audit(tx, c, "change.create", { type: "planned_change", id: r!.id as string }, null, { ...v });
  return r!.id as string;
}

export async function removePlannedChange(tx: Tx, c: Caller, id: string): Promise<void> {
  requireEdit(c);
  const [r] = await tx`UPDATE planned_changes SET active = false WHERE id = ${id} AND active RETURNING name`;
  if (!r) throw badInput("That change was not found.");
  await audit(tx, c, "change.remove", { type: "planned_change", id }, { name: r.name }, null);
}

export async function cashOnHand(tx: Tx): Promise<{ amountCents: bigint; on: string } | null> {
  const [r] = await tx`SELECT amount_cents, to_char(on_date, 'YYYY-MM-DD') AS d FROM cash_on_hand`;
  return r ? { amountCents: r.amount_cents as bigint, on: r.d as string } : null;
}

export async function setCashOnHand(tx: Tx, c: Caller, amountCents: bigint, today: string): Promise<void> {
  requireEdit(c);
  checkAmount(amountCents < 0n ? -amountCents : amountCents);
  const before = await cashOnHand(tx);
  await tx`INSERT INTO cash_on_hand (tenant_id, amount_cents, on_date, updated_by) VALUES (${c.tenantId}, ${amountCents}, ${today}, ${c.userId})
    ON CONFLICT (tenant_id) DO UPDATE SET amount_cents = EXCLUDED.amount_cents, on_date = EXCLUDED.on_date, updated_by = EXCLUDED.updated_by, updated_at = now()`;
  await audit(tx, c, "cash.set", { type: "tenant", id: c.tenantId }, before, { amountCents, on: today });
}

/**
 * Each category's plan for a run of months, from the active budgets. Default chosen here: a
 * month no budget covers uses the nearest planned month, so the forecast can cross a year end.
 */
export async function plansOver(tx: Tx, months: readonly Month[]): Promise<{ budget: BudgetRow | null; planned: (categoryId: string) => bigint[] }> {
  const rows = await tx`SELECT id FROM budgets WHERE mode = 'personal' AND status = 'active' ORDER BY budget_year, id`;
  const list: { b: BudgetRow; months: Month[]; figures: Figures }[] = [];
  for (const r of rows) {
    const b = await loadBudget(tx, r.id as string, "personal");
    list.push({ b, months: budgetMonths(b), figures: await personalFigures(tx, b.id) });
  }
  const pick = (m: Month): Record<string, string> => {
    const inside = list.find((x) => x.months.includes(m));
    if (inside) return inside.figures[m] ?? {};
    const past = list.filter((x) => x.months[11]! < m).at(-1);
    if (past) return past.figures[past.months[11]!] ?? {};
    const ahead = list.find((x) => x.months[0]! > m);
    return ahead ? (ahead.figures[ahead.months[0]!] ?? {}) : {};
  };
  const figures = months.map(pick);
  const budget = list.find((x) => x.months.includes(months[0]!)) ?? list.find((x) => x.months[0]! > months[0]!) ?? list.at(-1) ?? null;
  return { budget: budget?.b ?? null, planned: (id) => figures.map((f) => BigInt(f[id] ?? "0")) };
}

export interface ForecastView {
  /** True with the paid plan: 12 months and both sides. Free gets this month and next, and no asIs. */
  full: boolean;
  budgetId: string | null;
  cash: { amountCents: bigint; on: string } | null;
  /** With the saved plan (or the extra being tried). */
  plan: ForecastMonth[];
  /** If nothing changes: only minimum payments, and nothing put toward goals. */
  asIs: ForecastMonth[];
  extraCents: bigint;
  order: PayoffOrder;
  payoffMonth: Month | null;
  changes: PlannedChange[];
  hasIncome: boolean;
  /** How much more a usual month brings than the lowest one the plan uses. */
  usualMoreCents: bigint;
  /** The plan runs short, and holding off on savings and extra debt payments would keep cash above zero. */
  holdCovers: boolean;
}

export async function forecastView(tx: Tx, c: Caller, today: string, attempt: { extraCents?: bigint } = {}): Promise<ForecastView> {
  const full = c.features.has("payoff_forecast");
  if (attempt.extraCents !== undefined) {
    requireFeature(c, "payoff_forecast");
    checkAmount(attempt.extraCents);
  }
  const ahead = full ? FORECAST_MONTHS : FREE_FORECAST_MONTHS;
  const months = Array.from({ length: ahead + 1 }, (_, i) => addMonths(monthOf(today), i));
  const { budget, planned } = await plansOver(tx, months);
  const cats = await tx`SELECT id, name, kind FROM categories WHERE active ORDER BY name, id`;
  const sources = await listIncomeSources(tx);
  const bills = await listBills(tx, today);
  const debts = await listDebts(tx);
  const saved = await debtPlan(tx);
  const goals = (await listGoals(tx, today)).filter((g) => g.status === "active");
  const cash = await cashOnHand(tx);
  const changes = await listPlannedChanges(tx);
  const order = saved?.order ?? "smallest";
  const extraCents = attempt.extraCents ?? saved?.extraCents ?? 0n;

  // A debt's own category and the extra line are replaced by the payoff itself.
  const debtCats = new Set([...debts.map((d) => d.categoryId), ...(debts.length && saved?.categoryId ? [saved.categoryId] : [])]);
  const payday = (s: IncomeSource): DatedAmount[] =>
    s.nextOn && !s.varies
      ? [{ name: s.name, amountCents: s.amountCents, monthlyCents: monthlyEquivalent(s.amountCents, s.frequency), frequency: s.frequency, startsOn: s.nextOn }]
      : [];
  const billOf = (categoryId: string): DatedAmount[] =>
    bills
      .filter((b) => b.categoryId === categoryId)
      .map((b) => ({ name: b.name, amountCents: b.amountCents, monthlyCents: monthlyEquivalent(b.amountCents, b.frequency), frequency: b.frequency, startsOn: b.startsOn, endsOn: b.endsOn }));

  const income: ForecastLine[] = [];
  const spending: ForecastLine[] = [];
  const savings: ForecastInput["savings"][number][] = [];
  for (const cat of cats) {
    const id = cat.id as string;
    if (debtCats.has(id)) continue;
    const plannedCents = planned(id);
    const name = cat.name as string;
    if (cat.kind === "income") income.push({ name, plannedCents, dated: sources.filter((s) => s.categoryId === id).flatMap(payday) });
    else if (cat.kind === "savings" || cat.kind === "goal") {
      const g = goals.find((x) => x.categoryId === id);
      savings.push({ name, plannedCents, remainingCents: g ? g.pace.remainingCents : null });
    } else spending.push({ name, plannedCents, dated: billOf(id) });
  }

  const startMonth = payoffStart(today);
  const base = { today, months: ahead, startCashCents: cash?.amountCents ?? 0n, income, spending, debts, changes };
  const payoff = runPayoff({ debts, order, extraCents, startMonth });
  const plan = runForecast({ ...base, savings, payoff });
  const held = runForecast({ ...base, savings: [], payoff: runPayoff({ debts, order, extraCents: 0n, startMonth, rollOver: false }) });
  return {
    full,
    budgetId: budget?.id ?? null,
    cash,
    plan,
    asIs: full ? held : [],
    holdCovers: plan.some((m) => m.short) && !held.some((m) => m.short),
    extraCents,
    order,
    payoffMonth: payoff.payoffMonth,
    changes,
    usualMoreCents: sources.reduce((t, s) => t + (s.varies && s.usualCents !== null ? s.usualCents - s.amountCents : 0n), 0n),
    hasIncome: income.some((l) => l.plannedCents.some((v) => v > 0n)),
  };
}
