import type { Tx } from "@livingbudget/db";
import { addMonths, goalPace, monthOf, runPayoff, type GoalPace, type Month, type RealityResult } from "@livingbudget/engine";
import type { Caller } from "./access.js";
import { addDebt, cleanDebt, closeDebt, debtPlan, isPayoffOrder, listDebts, payoffStart, saveDebtPlan, updateDebt } from "./debts.js";
import { badInput } from "./errors.js";
import { addPlannedChange, cleanChange, listPlannedChanges, removePlannedChange } from "./forecast.js";
import { closeGoal, createGoal, listGoals, scheduleGoal, updateGoal } from "./goals.js";
import { checkAmount } from "./plans.js";

// What the household and business setups share: goals with their reasons, debts and the payoff
// choice, and dated changes ahead. Amounts in answers are cents as text, so the JSON is exact.
// `ref` is the row an answer came from when the person runs setup again.

export const MAX_GOALS = 3;
const MAX_ROWS = 40;

export interface SetupGoal { key: string; ref: string | null; kind: "savings" | "debt" | "steady"; name: string; why: string; target: string; date: string; saved: string }
export interface SetupDebt { ref: string | null; name: string; kind: string; balance: string; rate: number; minimum: string; dueOn: string; pastDue: boolean }
export interface SetupChange { ref: string | null; name: string; amount: string; startsOn: string; endsOn: string; once: boolean }


export interface SharedAnswers {
  goals: SetupGoal[];
  debts: SetupDebt[];
  order: "smallest" | "highest_rate";
  extra: string;
  changes: SetupChange[];
}
type Had = { had: { goals: string[]; debts: string[]; changes: string[] } };

export const big = (v: string | null) => BigInt(v || "0");
export const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));
export function cents(v: string, message: string, min = 0n): bigint {
  if (!/^\d{1,12}$/.test(v)) throw badInput(message);
  const n = BigInt(v);
  checkAmount(n);
  if (n < min) throw badInput(message);
  return n;
}
export function title(v: string, what: string): string {
  const n = v.trim();
  if (n.length < 1 || n.length > 60) throw badInput(`Give ${what} a name of 1 to 60 characters.`);
  return n;
}


export function rows<T>(xs: T[]): T[] {
  if (xs.length > MAX_ROWS) throw badInput(`Use ${MAX_ROWS} rows or fewer.`);
  return xs;
}
/** Rows that were there when the run began and are not any more. */
export const gone = (had: string[], now: { ref: string | null }[]) => had.filter((id) => !now.some((x) => x.ref === id));
export const refs = (xs: { ref: string | null }[]) => xs.map((x) => x.ref).filter((x): x is string => !!x);

export function noTwice(names: string[]): void {
  const seen = new Set<string>();
  for (const n of names) {
    const k = n.trim().toLowerCase();
    if (seen.has(k)) throw badInput(`${n} is used twice. Give each line its own name.`);
    seen.add(k);
  }
}

export function checkRunDay(day: number): void {
  if (!Number.isInteger(day) || day < 1 || day > 28) throw badInput("Pick a day from 1 to 28.");
}

export function cleanGoals(goals: SetupGoal[], today: string): SetupGoal[] {
  if (goals.length > MAX_GOALS) throw badInput(`Start with ${MAX_GOALS} goals or fewer. You can add more later.`);
  const out = goals.map((g) => {
    const why = g.why.trim();
    if (why.length > 300) throw badInput("Keep each reason to 300 characters or fewer.");
    if (g.kind !== "savings") return { ...g, ref: null, name: g.kind === "debt" ? "Pay off debt" : "Get through the month", why, target: "0", date: "", saved: "0" };
    const name = title(g.name, "each savings goal");
    cents(g.target, `Enter how much you want to save for ${name}.`, 1n);
    cents(g.saved || "0", `Enter what you have saved for ${name} so far, or leave it blank.`);
    if (!isDate(g.date) || g.date < today) throw badInput(`Pick a date from today on for ${name}.`);
    return { ...g, name, why, saved: g.saved || "0" };
  });
  for (const k of ["debt", "steady"]) if (out.filter((g) => g.kind === k).length > 1) throw badInput("Pick each kind of goal once, apart from savings.");
  return out;
}

export function cleanDebts(a: Pick<SharedAnswers, "debts" | "order" | "extra">, today: string): Pick<SharedAnswers, "debts" | "extra"> {
  const debts = rows(a.debts).map((d) => {
    const v = cleanDebt({ name: d.name, kind: d.kind, balanceCents: big(d.balance), rateMilliPct: d.rate, minimumCents: big(d.minimum), dueOn: d.dueOn, pastDue: d.pastDue });
    if (!d.ref && d.dueOn < today) throw badInput(`That due date for ${v.name} has passed. Pick the next one, and tick past due if you missed the last.`);
    return { ...d, name: v.name };
  });
  if (!isPayoffOrder(a.order)) throw badInput("Pick which debt to pay first.");
  cents(a.extra || "0", "Enter the extra you could put toward debt, or leave it blank.");
  return { debts, extra: debts.length ? a.extra || "0" : "0" };
}

export const cleanChanges = (changes: SetupChange[]): SetupChange[] =>
  rows(changes).map((x) => ({ ...x, name: cleanChange({ name: x.name, amountCents: BigInt(x.amount), startsOn: x.startsOn, endsOn: x.endsOn || null, once: x.once }).name }));

/** What is already recorded, as answers. */
export async function sharedAnswers(tx: Tx, c: Caller, today: string): Promise<SharedAnswers> {
  const goals = (await listGoals(tx, today)).filter((g) => g.status === "active").slice(0, MAX_GOALS);
  const changes = (await listPlannedChanges(tx)).filter((x) => (x.once ? x.startsOn >= today : !x.endsOn || x.endsOn >= today));
  const whys = await myWhys(tx, c);
  const saved = await debtPlan(tx);
  const out: SetupGoal[] = goals.map((g) => ({ key: g.id, ref: g.id, kind: "savings", name: g.name, why: whys.find((w) => w.goalId === g.id)?.why ?? "", target: String(g.targetCents), date: g.targetDate ?? "", saved: String(g.savedCents > 0n ? g.savedCents : 0n) }));
  for (const w of whys) if (w.kind !== "savings" && out.length < MAX_GOALS) out.push({ key: w.kind, ref: null, kind: w.kind, name: "", why: w.why, target: "0", date: "", saved: "0" });
  return {
    goals: out,
    debts: (await listDebts(tx)).map((d) => ({ ref: d.id, name: d.name, kind: d.kind, balance: String(d.balanceCents), rate: d.rateMilliPct, minimum: String(d.minimumCents), dueOn: d.dueOn, pastDue: d.pastDue })),
    order: saved?.order ?? "smallest",
    extra: String(saved?.extraCents ?? 0n),
    changes: changes.map((x) => ({ ref: x.id, name: x.name, amount: String(x.amountCents), startsOn: x.startsOn, endsOn: x.endsOn ?? "", once: x.once })),
  };
}

/** Savings goals with what each needs a month. */
export const paceGoals = (goals: SetupGoal[], today: string): { g: SetupGoal; p: GoalPace }[] =>
  goals.filter((g) => g.kind === "savings").map((g) => ({ g, p: goalPace({ targetCents: big(g.target), savedCents: big(g.saved), today, targetDate: g.date, recentMonthlyCents: [] }) }));

export const staleChoice = () => badInput("Your numbers have changed. Look at the choices again.");

/** One goal moved to the reality check's later date or smaller amount. */
export function moveGoal(goals: SetupGoal[], key: string, how: "later" | "smaller", reality: RealityResult, today: string): SetupGoal[] {
  const option = reality.options.find((o) => o.id === key);
  return goals.map((g) => {
    if (g.key !== key) return g;
    if (how === "later" && option?.laterMonths) return { ...g, date: dateAfterMonths(today, option.laterMonths) };
    if (how === "smaller" && option?.smallerRemainingCents) return { ...g, target: String(big(g.saved) + option.smallerRemainingCents) };
    throw staleChoice();
  });
}

/** The last day of a month so many months after today's, which is how a goal's months are counted. */
export function dateAfterMonths(today: string, months: number): string {
  const m = addMonths(monthOf(today), months);
  return `${m}-${String(new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0)).getUTCDate()).padStart(2, "0")}`;
}

/**
 * The debt-free month from the answers so far, and with the paid plan the interest it saves next
 * to paying only the minimums. Null without debts.
 */
export function setupPayoff(c: Caller, a: Pick<SharedAnswers, "debts" | "order" | "extra">, today: string): { payoffMonth: Month | null; interestSavedCents: bigint | null } | null {
  if (!a.debts.length) return null;
  const debts = a.debts.map((d, i) => ({ id: String(i), name: d.name, balanceCents: big(d.balance), rateMilliPct: d.rate, minimumCents: big(d.minimum) }));
  const base = { debts, order: a.order, startMonth: payoffStart(today) };
  const plan = runPayoff({ ...base, extraCents: big(a.extra) });
  const least = runPayoff({ ...base, extraCents: 0n, rollOver: false });
  const both = c.features.has("payoff_forecast") && plan.interestCents !== null && least.interestCents !== null;
  return { payoffMonth: plan.payoffMonth, interestSavedCents: both ? least.interestCents! - plan.interestCents! : null };
}


/** Write the goals and the person's reasons. Returns each goal category's monthly plan. */
export async function writeGoals(tx: Tx, c: Caller, a: SharedAnswers & Had, today: string): Promise<{ categoryId: string; cents: bigint }[]> {
  const plans: { categoryId: string; cents: bigint }[] = [];
  // Goals, each with its reason. A reason is only ever shown to the person who wrote it.
  const goals = await listGoals(tx, today);
  for (const id of gone(a.had.goals, a.goals)) {
    const g = goals.find((x) => x.id === id && x.status === "active");
    if (!g) continue;
    await closeGoal(tx, c, id, "stopped");
    plans.push({ categoryId: g.categoryId, cents: 0n });
  }
  await tx`UPDATE goal_whys SET active = false WHERE user_id = ${c.userId} AND active`;
  for (const g of a.goals) {
    let goalId: string | null = null;
    if (g.kind === "savings") {
      const old = g.ref ? goals.find((x) => x.id === g.ref && x.status === "active") : undefined;
      if (old) {
        goalId = old.id;
        // "Saved so far" includes what was put in since the goal began, so only the difference moves its start.
        const start = old.startSavedCents + big(g.saved) - old.savedCents;
        if (start < 0n) throw badInput(`${g.name} already has more than that recorded. Change it on the Goals page.`);
        await updateGoal(tx, c, old.id, { name: g.name, targetCents: big(g.target), targetDate: g.date, alreadySavedCents: start }, today);
      } else {
        const cat = ((await tx`SELECT id, kind FROM categories WHERE active AND lower(name) = lower(${g.name})`)[0] ?? null) as { id: string; kind: string } | null;
        goalId = await createGoal(tx, c, { name: g.name, targetCents: big(g.target), targetDate: g.date, alreadySavedCents: big(g.saved), categoryId: cat && (cat.kind === "goal" || cat.kind === "savings") ? cat.id : null }, today);
      }
      const row = (await listGoals(tx, today)).find((x) => x.id === goalId)!;
      const monthly = row.pace.monthlyNeededCents ?? 0n;
      if (monthly > 0n && !row.schedule?.locked) await scheduleGoal(tx, c, goalId, today);
      plans.push({ categoryId: row.categoryId, cents: monthly });
    }
    if (g.why) await tx`INSERT INTO goal_whys (tenant_id, user_id, kind, goal_id, why) VALUES (${c.tenantId}, ${c.userId}, ${g.kind}, ${goalId}, ${g.why})`;
  }
  return plans;
}

/** Write the debts, then the payoff choice. */
export async function writeDebts(tx: Tx, c: Caller, a: SharedAnswers & Had, today: string): Promise<void> {
  for (const id of gone(a.had.debts, a.debts)) if ((await listDebts(tx)).some((d) => d.id === id)) await closeDebt(tx, c, id, "stopped", today);
  for (const d of a.debts) {
    const f = { name: d.name, kind: d.kind, balanceCents: big(d.balance), rateMilliPct: d.rate, minimumCents: big(d.minimum), dueOn: d.dueOn, pastDue: d.pastDue };
    if (d.ref && a.had.debts.includes(d.ref)) await updateDebt(tx, c, d.ref, f, today);
    else await addDebt(tx, c, f, today);
  }
  if (a.debts.length || (await debtPlan(tx))) await saveDebtPlan(tx, c, { order: a.order, extraCents: big(a.extra) }, today);
}

export async function writeChanges(tx: Tx, c: Caller, a: SharedAnswers & Had): Promise<void> {
  // Dated changes ahead: simplest is to replace the ones this run listed.
  for (const id of a.had.changes) if ((await listPlannedChanges(tx)).some((x) => x.id === id)) await removePlannedChange(tx, c, id);
  for (const x of a.changes) await addPlannedChange(tx, c, { name: x.name, amountCents: BigInt(x.amount), startsOn: x.startsOn, endsOn: x.endsOn || null, once: x.once });
}

export interface MyWhy {
  kind: "savings" | "debt" | "steady";
  goalId: string | null;
  goal: string | null;
  why: string;
}

/** The caller's own reasons. Row level security hides everyone else's. */
export async function myWhys(tx: Tx, c: Caller): Promise<MyWhy[]> {
  if (!c.userId || c.assistant || c.site) return [];
  const rows = await tx`SELECT w.kind, w.goal_id, w.why, g.name FROM goal_whys w LEFT JOIN savings_goals g ON g.id = w.goal_id
    WHERE w.user_id = ${c.userId} AND w.active AND (g.id IS NULL OR g.status = 'active') ORDER BY w.created_at, w.id`;
  return rows.map((r) => ({ kind: r.kind as MyWhy["kind"], goalId: (r.goal_id as string | null) ?? null, goal: (r.name as string | null) ?? null, why: r.why as string }));
}
