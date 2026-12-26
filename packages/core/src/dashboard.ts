import type { Tx } from "@livingbudget/db";
import { addMonths, business, dueDates, monthOf, monthShare, type Month } from "@livingbudget/engine";
import type { Caller } from "./access.js";
import { listBills } from "./bills.js";
import { businessForecastView, businessNumbers, paymentOf } from "./business-cash.js";
import { booksPeriod } from "./business.js";
import { debtFreeMonth, listDebts } from "./debts.js";
import { forecastView } from "./forecast.js";
import { listGoals } from "./goals.js";
import { budgetMonths, loadBudget } from "./plans.js";
import { personalVsActual } from "./vs-actual.js";

// The customer's dashboard: how saving, debt, cash and spending stand today, from the same
// functions the detail pages use. Read only. The words are the page's job (lib/dashboard-view).

/** Default chosen here: cash typed in more than this many days ago is asked for again, and not cheered. */
export const CASH_FRESH_DAYS = 14;

export interface DashboardSaved {
  savedCents: bigint;
  /** What counts toward the targets: nothing past a goal's own target. */
  countedCents: bigint;
  targetCents: bigint;
  monthCents: bigint;
  goals: { name: string; savedCents: bigint; targetCents: bigint; monthCents: bigint; reached: boolean; projectedMonth: Month | null }[];
}
export interface DashboardDebt {
  /** Start balances less what is left; never below zero. */
  paidCents: bigint;
  startCents: bigint;
  freeMonth: Month | null;
  /** Debts still being paid first, then the ones paid off. */
  debts: { name: string; startCents: bigint; leftCents: bigint; paidOff: boolean }[];
  pastDue: string[];
}
export interface DashboardShort {
  on: string;
  because: string | null;
  lowCents: bigint;
  lowOn: string;
  days: number;
  /** Holding off on savings and extra debt payments would keep cash above zero. */
  holdCovers: boolean;
}
export interface DashboardBills {
  through: string;
  bills: { name: string; dueOn: string; amountCents: bigint; covered: boolean }[];
}
export interface DashboardSpending {
  budgetId: string;
  month: Month;
  /** False when this month has nothing recorded yet and last month is shown. */
  current: boolean;
  daysLeft: number;
  uncategorized: number;
  rows: { name: string; plannedCents: bigint; actualCents: bigint }[];
}
export interface DashboardBooks {
  /** The plan these come from; the first one when there are several companies. */
  budgetId: string;
  /** The last month every company's books cover. */
  through: Month;
  salesCents: bigint;
  planSalesCents: bigint;
  months: { month: Month; salesCents: bigint; planCents: bigint }[];
  overhead: { name: string; plannedCents: bigint; actualCents: bigint }[];
}
export interface Dashboard {
  business: boolean;
  today: string;
  /** An active budget or plan is in place. */
  hasPlan: boolean;
  /** Nothing to show yet: no plan, goals, debts or bills. */
  isNew: boolean;
  cash: { amountCents: bigint; on: string; fresh: boolean } | null;
  /** The plan has pay in it (household) or was made with the setup (business), so cash can be forecast. */
  canForecast: boolean;
  short: DashboardShort | null;
  saved: DashboardSaved | null;
  debt: DashboardDebt | null;
  bills: DashboardBills | null;
  spending: DashboardSpending | null;
  /** Business: cash at the end of each forecast month. */
  cashMonths: { month: Month; endCents: bigint; lowCents: bigint; lowOn: string }[];
  books: DashboardBooks | null;
  /** Checkup suggestions waiting for a yes or no, and the budget they are on. */
  waiting: { count: number; budgetId: string } | null;
}

const total = (xs: readonly bigint[]) => xs.reduce((a, b) => a + b, 0n);
const least = (a: bigint, b: bigint) => (a < b ? a : b);
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
const lastDay = (m: Month) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0)).toISOString().slice(0, 10);

async function savedPart(tx: Tx, today: string): Promise<DashboardSaved | null> {
  const goals = await listGoals(tx, today);
  if (!goals.length) return null;
  return {
    savedCents: total(goals.map((g) => g.savedCents)),
    countedCents: total(goals.map((g) => (g.savedCents < 0n ? 0n : least(g.savedCents, g.targetCents)))),
    targetCents: total(goals.map((g) => g.targetCents)),
    monthCents: total(goals.map((g) => g.monthCents)),
    goals: goals.map((g) => ({ name: g.name, savedCents: g.savedCents, targetCents: g.targetCents, monthCents: g.monthCents, reached: g.status === "reached" || g.pace.status === "reached", projectedMonth: g.pace.projectedMonth })),
  };
}

async function debtPart(tx: Tx, today: string): Promise<DashboardDebt | null> {
  const rows = await tx`SELECT name, start_balance_cents, balance_cents, status FROM debts WHERE status IN ('active', 'paid') ORDER BY status, balance_cents DESC, name, id`;
  if (!rows.length) return null;
  const debts = rows.map((r) => ({ name: r.name as string, startCents: r.start_balance_cents as bigint, leftCents: r.balance_cents as bigint, paidOff: r.status === "paid" }));
  const startCents = total(debts.map((d) => d.startCents));
  const paid = startCents - total(debts.map((d) => d.leftCents));
  return { paidCents: paid > 0n ? paid : 0n, startCents, freeMonth: await debtFreeMonth(tx, today), debts, pastDue: (await listDebts(tx)).filter((d) => d.pastDue).map((d) => d.name) };
}

function shortOf(plan: readonly { short: { on: string; because: string | null } | null; lowCents: bigint; lowOn: string }[], today: string, holdCovers: boolean): DashboardShort | null {
  const m = plan.find((x) => x.short);
  return m ? { on: m.short!.on, because: m.short!.because, lowCents: m.lowCents, lowOn: m.lowOn, days: daysBetween(today, m.short!.on), holdCovers } : null;
}

async function spendingPart(tx: Tx, c: Caller, today: string): Promise<DashboardSpending | null> {
  const budgets = [];
  for (const r of await tx`SELECT id FROM budgets WHERE mode = 'personal' AND status = 'active' ORDER BY budget_year DESC, id`) budgets.push(await loadBudget(tx, r.id as string, "personal"));
  const now = monthOf(today);
  // Default chosen here: until this month has spending in it, last month stays on the dial.
  for (const month of [now, addMonths(now, -1)]) {
    const budget = budgets.find((b) => budgetMonths(b).includes(month));
    if (!budget) continue;
    const rows = (await personalVsActual(tx, c, budget.id, month)).rows
      .filter((r) => r.kind === "variable" && (r.plannedCents > 0n || r.actualCents > 0n))
      .map((r) => ({ name: r.name, plannedCents: r.plannedCents, actualCents: r.actualCents }));
    if (!rows.some((r) => r.actualCents !== 0n)) continue;
    const [u] = await tx`SELECT count(*)::int AS n FROM transactions WHERE posted_date >= ${`${month}-01`} AND posted_date <= ${lastDay(month)}
      AND category_id IS NULL AND amount_cents < 0 AND NOT transfer AND NOT pending`;
    return { budgetId: budget.id, month, current: month === now, daysLeft: month === now ? daysBetween(today, lastDay(month)) : 0, uncategorized: Number(u!.n), rows };
  }
  return null;
}

/**
 * Sales and overhead against the plan, through the last full month the books cover. Defaults
 * chosen here: planned sales follow the plan's busy months; an overhead line's plan so far is
 * its even share, or the payments that have come due when that is more, so a bill paid once a
 * year does not read as over; lines with no books account are left out, since nothing says what
 * was spent. Companies are added together, through the last month all of their books cover.
 */
async function booksPart(tx: Tx, today: string): Promise<DashboardBooks | null> {
  const now = monthOf(today);
  const seen = new Set<string>();
  const plans: { id: string; entityId: string; company: string; year: number; through: Month }[] = [];
  const rows = await tx`SELECT b.id, b.entity_id, b.budget_year, e.name FROM budgets b JOIN legal_entities e ON e.id = b.entity_id
    WHERE b.mode = 'business' AND b.status = 'active' AND e.active AND b.budget_year <= ${Number(today.slice(0, 4))} ORDER BY b.budget_year DESC, b.activated_at DESC, b.id`;
  for (const r of rows) {
    if (seen.has(r.entity_id as string)) continue;
    const [m] = await tx`SELECT to_char(max(month), 'YYYY-MM') AS m FROM ledger_monthly_totals WHERE entity_id = ${r.entity_id as string}
      AND month >= ${`${r.budget_year}-01-01`} AND month <= ${`${r.budget_year}-12-31`} AND month < ${`${now}-01`} AND posting_count > 0`;
    if (!m?.m) continue;
    seen.add(r.entity_id as string);
    plans.push({ id: r.id as string, entityId: r.entity_id as string, company: r.name as string, year: Number(r.budget_year), through: m.m as Month });
  }
  if (!plans.length) return null;
  const year = Math.max(...plans.map((p) => p.year));
  const same = plans.filter((p) => p.year === year);
  const through = same.map((p) => p.through).sort()[0]!;
  const upTo = Number(through.slice(5, 7));
  const months: DashboardBooks["months"] = Array.from({ length: upTo }, (_, i) => ({ month: addMonths(`${year}-01`, i), salesCents: 0n, planCents: 0n }));
  const overhead: DashboardBooks["overhead"] = [];
  for (const p of same) {
    const [d] = await tx`SELECT coalesce(sum(forecast_sales_cents), 0)::bigint AS s FROM budget_divisions WHERE budget_id = ${p.id} AND active`;
    const [i] = await tx`SELECT pricing_adjustment_cents FROM business_budget_inputs WHERE budget_id = ${p.id}`;
    const planCents = (d!.s as bigint) + ((i?.pricing_adjustment_cents as bigint | null) ?? 0n);
    const weights = (await businessNumbers(tx, p.id))?.weights ?? null;
    for (const m of months) {
      m.planCents += monthShare(planCents, weights, Number(m.month.slice(5, 7)));
      m.salesCents += business.lastYearOf((await booksPeriod(tx, p.entityId, { from: `${m.month}-01`, to: lastDay(m.month) })).accounts).sales;
    }
    const spent = new Map((await booksPeriod(tx, p.entityId, { from: `${year}-01-01`, to: lastDay(through) })).accounts.map((a) => [a.accountId, a.netCents]));
    const lines = await tx`SELECT l.name, l.amount_cents, l.pay_frequency, to_char(l.next_on, 'YYYY-MM-DD') AS next_on, array_agg(m.account_id) AS accounts
      FROM budget_overhead_lines l JOIN budget_account_maps m ON m.target_id = l.id AND m.budget_id = l.budget_id AND m.target = 'overhead_line' AND m.active
      WHERE l.budget_id = ${p.id} AND l.active AND NOT l.owner_pay GROUP BY l.id ORDER BY l.position, l.id`;
    for (const l of lines) {
      const yearCents = l.amount_cents as bigint;
      const even = total(months.map((m) => monthShare(yearCents, null, Number(m.month.slice(5, 7)))));
      const every = l.pay_frequency as "quarterly" | "yearly" | string | null;
      let due = 0n;
      if ((every === "quarterly" || every === "yearly") && l.next_on) {
        // The dates repeat each year, so the next one says when this year's fell.
        const startsOn = `${year - 1}${(l.next_on as string).slice(4)}`.replace(/-02-29$/, "-02-28");
        due = paymentOf(yearCents, every) * BigInt(dueDates({ startsOn, frequency: every }, `${year}-01-01`, lastDay(through)).length);
      }
      overhead.push({
        name: same.length > 1 ? `${l.name as string}, ${p.company}` : (l.name as string),
        plannedCents: due > even ? due : even,
        actualCents: total((l.accounts as string[]).map((a) => spent.get(a) ?? 0n)),
      });
    }
  }
  return { budgetId: same[0]!.id, through, salesCents: total(months.map((m) => m.salesCents)), planSalesCents: total(months.map((m) => m.planCents)), months: months.slice(-3), overhead };
}

/** Everything the dashboard shows. Null for a business without a business plan. */
export async function dashboard(tx: Tx, c: Caller, today: string): Promise<Dashboard | null> {
  const [t] = await tx`SELECT mode FROM tenants`;
  const isBusiness = t!.mode === "business";
  if (isBusiness && !c.features.has("business_budget")) return null;
  const hasPlan = (await tx`SELECT 1 FROM budgets WHERE status = 'active' LIMIT 1`).length > 0;
  const saved = await savedPart(tx, today);
  const debt = await debtPart(tx, today);
  const [w] = await tx`SELECT budget_id, count(*)::int AS n FROM proposals WHERE status = 'open' GROUP BY budget_id ORDER BY n DESC, budget_id LIMIT 1`;
  const waiting = w ? { count: Number(w.n), budgetId: w.budget_id as string } : null;
  const cashOf = (v: { cash: { amountCents: bigint; on: string } | null }) => (v.cash ? { ...v.cash, fresh: daysBetween(v.cash.on, today) <= CASH_FRESH_DAYS } : null);
  const base = { business: isBusiness, today, hasPlan, saved, debt, waiting };

  if (isBusiness) {
    const v = await businessForecastView(tx, c, today);
    const cash = cashOf(v);
    const canForecast = v.companies.length > 0;
    return {
      ...base,
      isNew: !hasPlan && !saved && !debt,
      cash,
      canForecast,
      short: cash && canForecast ? shortOf(v.plan, today, v.asIs.length > 0 && !v.asIs.some((m) => m.short)) : null,
      bills: null,
      spending: null,
      cashMonths: cash && canForecast ? v.plan.map((m) => ({ month: m.month, endCents: m.endCashCents, lowCents: m.lowCents, lowOn: m.lowOn })) : [],
      books: await booksPart(tx, today),
    };
  }

  const list = await listBills(tx, today);
  const v = await forecastView(tx, c, today);
  const cash = cashOf(v);
  const canForecast = !!v.budgetId && v.hasIncome;
  const short = cash && canForecast ? shortOf(v.plan, today, v.holdCovers) : null;
  const through = lastDay(addMonths(monthOf(today), 1));
  const due = list.flatMap((b) => dueDates(b, today, through).map((dueOn) => ({ name: b.name, dueOn, amountCents: b.amountCents, covered: !short || dueOn < short.on })));
  due.sort((a, b) => (a.dueOn < b.dueOn ? -1 : a.dueOn > b.dueOn ? 1 : a.name < b.name ? -1 : 1));
  return {
    ...base,
    isNew: !hasPlan && !saved && !debt && list.length === 0,
    cash,
    canForecast,
    short,
    bills: due.length ? { through, bills: due } : null,
    spending: await spendingPart(tx, c, today),
    cashMonths: [],
    books: null,
  };
}
