import type { Tx } from "@livingbudget/db";
import { addMonths, goalPace, monthOf, realityCheck, runPayoff, type Month, type RealityResult } from "@livingbudget/engine";
import { requireEdit, type Caller } from "./access.js";
import { audit, track } from "./audit.js";
import { addBill, isFrequency, listBills, stopBill, updateBill } from "./bills.js";
import { addDebt, cleanDebt, closeDebt, debtPlan, EXTRA_CATEGORY, ensureCategory, isPayoffOrder, listDebts, payoffStart, saveDebtPlan, updateDebt } from "./debts.js";
import { badInput, notFound } from "./errors.js";
import { addPlannedChange, cashOnHand, cleanChange, listIncomeSources, listPlannedChanges, plansOver, removePlannedChange, setCashOnHand } from "./forecast.js";
import { closeGoal, createGoal, listGoals, scheduleGoal, updateGoal } from "./goals.js";
import { activateBudget, checkAmount, monthlyEquivalent, openBudgets, setPlansFrom } from "./plans.js";
import { createPersonalBudget, setCommitmentLock } from "./setup.js";
import { setScheduledCheckups } from "./schedule.js";
import { myNoticePrefs, setNoticePref } from "./alerts.js";

// The guided setup. A person's answers are kept as their own draft, one step at a time, and
// nothing in the budget changes until they finish. Finishing writes everything in one
// transaction through the same functions the other screens use. Every amount is one the person
// typed, or the engine's own option they picked; nothing is ever filled in for them.

export const SITUATIONS = ["scratch", "short", "debt", "behind", "savings", "varies", "partner", "change", "business"] as const;
export type Situation = (typeof SITUATIONS)[number];
export const SETUP_STEPS = ["situation", "goals", "income", "bills", "spending", "personal", "debts", "changes", "check", "settings", "review"] as const;
export type SetupStep = (typeof SETUP_STEPS)[number];
export const MAX_GOALS = 3;
const MAX_ROWS = 40;
export const PERSONAL_LINE = "Money for you";

/** Suggested names only. A person keeps, renames or removes each one and types every amount. */
export const STARTER_BILLS = ["Rent or mortgage", "Electric and gas", "Water", "Phone", "Internet", "Car insurance"] as const;
export const STARTER_SPENDING: readonly { name: string; flexible: boolean }[] = [
  { name: "Groceries", flexible: false },
  { name: "Gas", flexible: false },
  { name: "Dining", flexible: true },
  { name: "Subscriptions", flexible: true },
  { name: "Household", flexible: true },
  { name: "Medical", flexible: false },
  { name: "Clothing", flexible: true },
];

// Amounts in answers are cents as text, so the JSON is exact. `ref` is the row an answer came
// from when the person runs setup again.
export interface SetupGoal { key: string; ref: string | null; kind: "savings" | "debt" | "steady"; name: string; why: string; target: string; date: string; saved: string }
export interface SetupIncome { ref: string | null; name: string; amount: string; frequency: string; nextOn: string; varies: boolean; usual: string; best: string }
export interface SetupBill { ref: string | null; name: string; amount: string; frequency: string; nextOn: string; locked: boolean; paidBy: string; /** One payment is owed from before; it counts today in the forecast. */ late?: boolean }
export interface SetupSpending { name: string; amount: string; flexible: boolean }
export interface SetupDebt { ref: string | null; name: string; kind: string; balance: string; rate: number; minimum: string; dueOn: string; pastDue: boolean }
export interface SetupChange { ref: string | null; name: string; amount: string; startsOn: string; endsOn: string; once: boolean }

export interface SetupAnswers {
  situations: Situation[];
  goals: SetupGoal[];
  incomes: SetupIncome[];
  cash: string | null;
  bills: SetupBill[];
  spending: SetupSpending[];
  /** Null until the person answers; zero only after they say so twice. */
  personal: string | null;
  debts: SetupDebt[];
  order: "smallest" | "highest_rate";
  extra: string;
  changes: SetupChange[];
  /** The person looked at a plan that does not fit and chose to keep it. */
  keepAnyway: boolean;
  checkups: boolean;
  runDay: number;
  reminders: boolean;
  /** Rows that were there when this run began, so one the person removes is stopped. */
  had: { incomes: string[]; bills: string[]; debts: string[]; goals: string[]; changes: string[]; spending: string[] };
}

export const emptyAnswers = (): SetupAnswers => ({
  situations: [],
  goals: [],
  incomes: [],
  cash: null,
  bills: [],
  spending: [],
  personal: null,
  debts: [],
  order: "smallest",
  extra: "0",
  changes: [],
  keepAnyway: false,
  checkups: true,
  runDay: 5,
  reminders: true,
  had: { incomes: [], bills: [], debts: [], goals: [], changes: [], spending: [] },
});

/** The steps this person sees: "What is changing" shows only when they said something is. */
export const stepsFor = (a: SetupAnswers): SetupStep[] => SETUP_STEPS.filter((s) => s !== "changes" || a.situations.includes("change") || a.changes.length > 0);

const big = (v: string | null) => BigInt(v || "0");
const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));
function cents(v: string, message: string, min = 0n): bigint {
  if (!/^\d{1,12}$/.test(v)) throw badInput(message);
  const n = BigInt(v);
  checkAmount(n);
  if (n < min) throw badInput(message);
  return n;
}
function title(v: string, what: string): string {
  const n = v.trim();
  if (n.length < 1 || n.length > 60) throw badInput(`Give ${what} a name of 1 to 60 characters.`);
  return n;
}

/** Check one step's answers and return them clean. Every step is checked again at the end. */
export function cleanStep(step: SetupStep, a: SetupAnswers, today: string): SetupAnswers {
  const rows = <T>(xs: T[]) => {
    if (xs.length > MAX_ROWS) throw badInput(`Use ${MAX_ROWS} rows or fewer.`);
    return xs;
  };
  const out = { ...a };
  if (step === "situation") {
    out.situations = SITUATIONS.filter((s) => a.situations.includes(s));
    if (!out.situations.length) throw badInput("Pick at least one, so we ask the right questions.");
  } else if (step === "goals") {
    if (a.goals.length > MAX_GOALS) throw badInput(`Start with ${MAX_GOALS} goals or fewer. You can add more later.`);
    out.goals = a.goals.map((g) => {
      const why = g.why.trim();
      if (why.length > 300) throw badInput("Keep each reason to 300 characters or fewer.");
      if (g.kind !== "savings") return { ...g, ref: null, name: g.kind === "debt" ? "Pay off debt" : "Get through the month", why, target: "0", date: "", saved: "0" };
      const name = title(g.name, "each savings goal");
      cents(g.target, `Enter how much you want to save for ${name}.`, 1n);
      cents(g.saved || "0", `Enter what you have saved for ${name} so far, or leave it blank.`);
      if (!isDate(g.date) || g.date < today) throw badInput(`Pick a date from today on for ${name}.`);
      return { ...g, name, why, saved: g.saved || "0" };
    });
    for (const k of ["debt", "steady"]) if (out.goals.filter((g) => g.kind === k).length > 1) throw badInput("Pick each kind of goal once, apart from savings.");
  } else if (step === "income") {
    out.incomes = rows(a.incomes).map((s) => {
      const name = title(s.name, "each kind of pay");
      if (!isFrequency(s.frequency)) throw badInput(`Pick how often ${name} comes.`);
      const amount = cents(s.amount, `Enter the amount for ${name}.`, s.varies ? 0n : 1n);
      if (!s.varies) {
        if (s.nextOn && !isDate(s.nextOn)) throw badInput(`Pick the next payday for ${name}.`);
        return { ...s, name, usual: "", best: "" };
      }
      const usual = s.usual ? cents(s.usual, `Enter a usual month for ${name}.`) : null;
      const best = s.best ? cents(s.best, `Enter a best month for ${name}.`) : null;
      if ((usual !== null && usual < amount) || (best !== null && best < (usual ?? amount))) throw badInput(`For ${name}, the lowest month should be the smallest and the best month the largest.`);
      return { ...s, name, frequency: "monthly", nextOn: "" };
    });
    if (!out.incomes.length) throw badInput("Add at least one kind of pay. Everything else in the plan is measured against it.");
    if (a.cash !== null) {
      if (!/^-?\d{1,12}$/.test(a.cash)) throw badInput("Enter the cash you have today, like 850.00.");
    }
  } else if (step === "bills") {
    out.bills = rows(a.bills).map((b) => {
      const name = title(b.name, "each bill");
      cents(b.amount, `Enter the amount for ${name}.`, 1n);
      if (!isFrequency(b.frequency)) throw badInput(`Pick how often ${name} is due.`);
      if (!isDate(b.nextOn)) throw badInput(`Pick the next due date for ${name}.`);
      if (!b.ref && b.nextOn < today) throw badInput(`That due date for ${name} has passed. Pick the next one, and tick past due if you still owe the last.`);
      return { ...b, name, paidBy: b.paidBy.trim().slice(0, 60) };
    });
  } else if (step === "spending") {
    out.spending = rows(a.spending).map((s) => {
      const name = title(s.name, "each kind of spending");
      cents(s.amount, `Enter a monthly amount for ${name}, or remove it.`, 1n);
      return { ...s, name };
    });
  } else if (step === "personal") {
    if (a.personal === null) throw badInput("Choose an amount for yourself, even a small one.");
    cents(a.personal, "Enter an amount, like 60.00.");
  } else if (step === "debts") {
    out.debts = rows(a.debts).map((d) => {
      const v = cleanDebt({ name: d.name, kind: d.kind, balanceCents: big(d.balance), rateMilliPct: d.rate, minimumCents: big(d.minimum), dueOn: d.dueOn, pastDue: d.pastDue });
      if (!d.ref && d.dueOn < today) throw badInput(`That due date for ${v.name} has passed. Pick the next one, and tick past due if you missed the last.`);
      return { ...d, name: v.name };
    });
    if (!isPayoffOrder(a.order)) throw badInput("Pick which debt to pay first.");
    cents(a.extra || "0", "Enter the extra you could put toward debt, or leave it blank.");
    out.extra = out.debts.length ? a.extra || "0" : "0";
  } else if (step === "changes") {
    out.changes = rows(a.changes).map((x) => ({ ...x, name: cleanChange({ name: x.name, amountCents: BigInt(x.amount), startsOn: x.startsOn, endsOn: x.endsOn || null, once: x.once }).name }));
  } else if (step === "settings") {
    if (!Number.isInteger(a.runDay) || a.runDay < 1 || a.runDay > 28) throw badInput("Pick a day from 1 to 28.");
  }
  // One name, one line: each of these becomes its own category in the budget.
  const seen = new Set<string>();
  for (const n of [...out.goals.filter((g) => g.kind === "savings"), ...out.incomes, ...out.bills, ...out.spending, ...out.debts].map((x) => x.name).concat(PERSONAL_LINE, EXTRA_CATEGORY)) {
    const k = n.trim().toLowerCase();
    if (seen.has(k)) throw badInput(`${n} is used twice. Give each line its own name.`);
    seen.add(k);
  }
  return out;
}

export interface SetupRun {
  id: string;
  step: SetupStep;
  answers: SetupAnswers;
}

const asStep = (v: unknown): SetupStep => ((SETUP_STEPS as readonly string[]).includes(String(v)) ? (v as SetupStep) : "situation");

/** This person's unfinished setup, or null. */
export async function openSetup(tx: Tx, c: Caller): Promise<SetupRun | null> {
  const [r] = await tx`SELECT id, step, answers FROM setup_runs WHERE user_id = ${c.userId} AND finished_at IS NULL`;
  return r ? { id: r.id as string, step: asStep(r.step), answers: { ...emptyAnswers(), ...(r.answers as Partial<SetupAnswers>) } } : null;
}

/** Begin setup, or go on with the one already begun. A second run starts from what the budget holds. */
export async function startSetup(tx: Tx, c: Caller, today: string): Promise<SetupRun> {
  requireEdit(c);
  const [t] = await tx`SELECT mode FROM tenants`;
  if (t?.mode !== "personal") throw notFound("Setup");
  const open = await openSetup(tx, c);
  if (open) return open;
  const answers = await answersFromBudget(tx, c, today);
  await tx`INSERT INTO setup_runs (tenant_id, user_id, answers) VALUES (${c.tenantId}, ${c.userId}, ${tx.json(answers as never)})
    ON CONFLICT (tenant_id, user_id) WHERE finished_at IS NULL DO NOTHING`;
  await track(tx, c, "setup.started");
  return (await openSetup(tx, c))!;
}

/** Save one step, and go on to the one after it unless told where. */
export async function saveSetupStep(tx: Tx, c: Caller, step: SetupStep, patch: Partial<SetupAnswers>, today: string, to?: SetupStep): Promise<SetupRun> {
  requireEdit(c);
  const run = await openSetup(tx, c);
  if (!run) throw badInput("Start setup again.");
  const { had: _had, ...rest } = patch;
  const answers = cleanStep(step, { ...run.answers, ...rest }, today);
  // Anything that changes the numbers means the person looks at the fit again.
  if (step !== "check" && step !== "settings") answers.keepAnyway = false;
  const steps = stepsFor(answers);
  const next = to ?? steps[steps.indexOf(step) + 1] ?? "review";
  await tx`UPDATE setup_runs SET answers = ${tx.json(answers as never)}, step = ${next} WHERE id = ${run.id}`;
  return { ...run, step: next, answers };
}

/** What the budget already holds, as answers, so running setup again edits it. */
async function answersFromBudget(tx: Tx, c: Caller, today: string): Promise<SetupAnswers> {
  const a = emptyAnswers();
  const { budget, planned } = await plansOver(tx, [planMonth(today)]);
  const plan = (id: string) => (budget ? planned(id)[0]! : 0n);
  const cats = await tx`SELECT id, name, kind, flexible FROM categories WHERE active ORDER BY created_at, name`;
  const sources = await listIncomeSources(tx);
  const bills = (await listBills(tx, today)).filter((b) => !b.debtId);
  const debts = await listDebts(tx);
  const goals = (await listGoals(tx, today)).filter((g) => g.status === "active").slice(0, MAX_GOALS);
  const changes = (await listPlannedChanges(tx)).filter((x) => x.once ? x.startsOn >= today : !x.endsOn || x.endsOn >= today);
  const whys = await myWhys(tx, c);
  const saved = await debtPlan(tx);
  const cash = await cashOnHand(tx);

  a.goals = goals.map((g) => ({ key: g.id, ref: g.id, kind: "savings", name: g.name, why: whys.find((w) => w.goalId === g.id)?.why ?? "", target: String(g.targetCents), date: g.targetDate ?? "", saved: String(g.savedCents > 0n ? g.savedCents : 0n) }));
  for (const w of whys) if (w.kind !== "savings" && a.goals.length < MAX_GOALS) a.goals.push({ key: w.kind, ref: null, kind: w.kind, name: "", why: w.why, target: "0", date: "", saved: "0" });
  a.incomes = sources.map((s) => ({ ref: s.id, name: s.name, amount: String(s.amountCents), frequency: s.frequency, nextOn: s.nextOn ?? "", varies: s.varies, usual: s.usualCents === null ? "" : String(s.usualCents), best: s.bestCents === null ? "" : String(s.bestCents) }));
  const paid = new Set(sources.map((s) => s.categoryId));
  for (const x of cats) if (x.kind === "income" && !paid.has(x.id as string) && plan(x.id as string) > 0n) a.incomes.push({ ref: null, name: x.name as string, amount: String(plan(x.id as string)), frequency: "monthly", nextOn: "", varies: false, usual: "", best: "" });
  a.bills = bills.map((b) => ({ ref: b.id, name: b.name, amount: String(b.amountCents), frequency: b.frequency, nextOn: b.nextDue ?? b.startsOn, locked: b.locked, paidBy: b.paidBy ?? "" }));
  const billed = new Set(bills.map((b) => b.categoryId));
  for (const x of cats) {
    const id = x.id as string;
    const spends = x.kind === "variable" || (x.kind === "fixed_bill" && !billed.has(id));
    if (!spends || plan(id) <= 0n) continue;
    if ((x.name as string).toLowerCase() === PERSONAL_LINE.toLowerCase()) a.personal = String(plan(id));
    else a.spending.push({ name: x.name as string, amount: String(plan(id)), flexible: x.flexible as boolean });
  }
  a.debts = debts.map((d) => ({ ref: d.id, name: d.name, kind: d.kind, balance: String(d.balanceCents), rate: d.rateMilliPct, minimum: String(d.minimumCents), dueOn: d.dueOn, pastDue: d.pastDue }));
  a.order = saved?.order ?? "smallest";
  a.extra = String(saved?.extraCents ?? 0n);
  a.changes = changes.map((x) => ({ ref: x.id, name: x.name, amount: String(x.amountCents), startsOn: x.startsOn, endsOn: x.endsOn ?? "", once: x.once }));
  // Cash moves every day, so only today's figure carries over.
  a.cash = cash && cash.on === today ? String(cash.amountCents) : null;
  if (budget) {
    const [s] = await tx`SELECT live_on, frequency, run_day FROM review_settings WHERE budget_id = ${budget.id}`;
    if (s) {
      a.checkups = s.live_on as boolean;
      if (s.frequency !== "weekly") a.runDay = Number(s.run_day);
    }
    a.reminders = (await myNoticePrefs(tx, c)).bill_reminders;
  }
  const refs = (xs: { ref: string | null }[]) => xs.map((x) => x.ref).filter((x): x is string => !!x);
  a.had = { incomes: refs(a.incomes), bills: refs(a.bills), debts: refs(a.debts), goals: refs(a.goals), changes: refs(a.changes), spending: a.spending.map((s) => s.name) };
  return a;
}

/**
 * The month a new plan starts. Default chosen here: from December 1 on, a new plan is for next
 * year, so nobody sets up a budget that is about to end.
 */
export const budgetYearFor = (today: string): number => Number(today.slice(0, 4)) + (today.slice(5, 7) === "12" ? 1 : 0);
const planMonth = (today: string) => (today.slice(5, 7) === "12" ? `${budgetYearFor(today)}-01` : today.slice(0, 7));

export const incomeMonthly = (s: SetupIncome) => monthlyEquivalent(big(s.amount), s.varies ? "monthly" : s.frequency);
export const billMonthly = (b: SetupBill) => monthlyEquivalent(big(b.amount), b.frequency);

export interface SetupTotals {
  incomeCents: bigint;
  /** How much more a usual month brings than the lowest one the plan uses. */
  usualMoreCents: bigint;
  billsCents: bigint;
  debtMinimumsCents: bigint;
  spendingCents: bigint;
  personalCents: bigint;
  otherCents: bigint;
  goals: { key: string; name: string; monthlyCents: bigint; monthsLeft: number }[];
  /** Net of the monthly changes ahead that do not end, once all have started. Not in the check itself. */
  aheadCents: bigint;
  reality: RealityResult;
}

/** The monthly picture from the answers so far, with the engine's reality check. */
export async function setupTotals(tx: Tx, a: SetupAnswers, today: string): Promise<SetupTotals> {
  const total = (xs: bigint[]) => xs.reduce((x, y) => x + y, 0n);
  const incomeCents = total(a.incomes.map(incomeMonthly));
  const billsCents = total(a.bills.map(billMonthly));
  const debtMinimumsCents = total(a.debts.map((d) => big(d.minimum)));
  const personalCents = big(a.personal);
  const savings = a.goals.filter((g) => g.kind === "savings");
  const paced = savings.map((g) => ({ g, p: goalPace({ targetCents: big(g.target), savedCents: big(g.saved), today, targetDate: g.date, recentMonthlyCents: [] }) }));
  // Savings already in the plan that this setup does not list, such as a fourth goal.
  const { budget, planned } = await plansOver(tx, [planMonth(today)]);
  let otherCents = 0n;
  if (budget) {
    const listed = new Set(savings.map((g) => g.name.trim().toLowerCase()));
    const mine = new Set((await listGoals(tx, today)).filter((g) => a.had.goals.includes(g.id)).map((g) => g.categoryId));
    for (const x of await tx`SELECT id, name FROM categories WHERE active AND kind IN ('savings', 'goal')`)
      if (!mine.has(x.id as string) && !listed.has((x.name as string).toLowerCase())) otherCents += planned(x.id as string)[0]!;
  }
  return {
    incomeCents,
    usualMoreCents: total(a.incomes.filter((s) => s.varies && s.usual).map((s) => big(s.usual) - big(s.amount))),
    billsCents,
    debtMinimumsCents,
    spendingCents: total(a.spending.map((s) => big(s.amount))),
    personalCents,
    otherCents,
    aheadCents: total(a.changes.filter((x) => !x.once && !x.endsOn).map((x) => BigInt(x.amount))),
    goals: paced.map(({ g, p }) => ({ key: g.key, name: g.name, monthlyCents: p.monthlyNeededCents ?? 0n, monthsLeft: p.monthsLeft ?? 1 })),
    reality: realityCheck({
      incomeCents,
      billsCents,
      debtMinimumsCents,
      spending: a.spending.map((s) => ({ id: s.name, amountCents: big(s.amount), flexible: s.flexible })),
      personalCents,
      otherCents,
      goals: paced.map(({ g, p }) => ({ id: g.key, remainingCents: p.remainingCents, monthsLeft: p.monthsLeft ?? 1 })),
      extraDebtCents: big(a.extra),
    }),
  };
}

/** The last day of a month so many months after today's, which is how a goal's months are counted. */
export function dateAfterMonths(today: string, months: number): string {
  const m = addMonths(monthOf(today), months);
  return `${m}-${String(new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0)).getUTCDate()).padStart(2, "0")}`;
}

export type SetupFix = { how: "later" | "smaller"; goal: string } | { how: "extra" } | { how: "trims" } | { how: "keep" };

/** Take one of the reality check's options. The amount is worked out again here, never sent in. */
export async function applySetupFix(tx: Tx, c: Caller, fix: SetupFix, today: string): Promise<void> {
  const run = await openSetup(tx, c);
  if (!run) throw badInput("Start setup again.");
  const a = run.answers;
  const save = (step: SetupStep, patch: Partial<SetupAnswers>) => saveSetupStep(tx, c, step, patch, today, "check");
  if (fix.how === "keep") return void (await save("check", { keepAnyway: true }));
  const { reality } = await setupTotals(tx, a, today);
  const stale = badInput("Your numbers have changed. Look at the choices again.");
  if (reality.fits) throw stale;
  if (fix.how === "extra") return void (await save("debts", { extra: String(reality.extraThatFitsCents) }));
  if (fix.how === "trims") {
    if (!reality.trims.length) throw stale;
    return void (await save("spending", { spending: a.spending.map((s) => ({ ...s, amount: String(reality.trims.find((t) => t.id === s.name)?.toCents ?? s.amount) })) }));
  }
  const { goal } = fix;
  const option = reality.options.find((o) => o.id === goal);
  const change = (g: SetupGoal): SetupGoal => {
    if (g.key !== goal) return g;
    if (fix.how === "later" && option?.laterMonths) return { ...g, date: dateAfterMonths(today, option.laterMonths) };
    if (fix.how === "smaller" && option?.smallerRemainingCents) return { ...g, target: String(big(g.saved) + option.smallerRemainingCents) };
    throw stale;
  };
  await save("goals", { goals: a.goals.map(change) });
}

/**
 * The debt-free month from the answers so far, and with the paid plan the interest it saves next
 * to paying only the minimums. Null without debts.
 */
export function setupPayoff(c: Caller, a: SetupAnswers, today: string): { payoffMonth: Month | null; interestSavedCents: bigint | null } | null {
  if (!a.debts.length) return null;
  const debts = a.debts.map((d, i) => ({ id: String(i), name: d.name, balanceCents: big(d.balance), rateMilliPct: d.rate, minimumCents: big(d.minimum) }));
  const base = { debts, order: a.order, startMonth: payoffStart(today) };
  const plan = runPayoff({ ...base, extraCents: big(a.extra) });
  const least = runPayoff({ ...base, extraCents: 0n, rollOver: false });
  const both = c.features.has("payoff_forecast") && plan.interestCents !== null && least.interestCents !== null;
  return { payoffMonth: plan.payoffMonth, interestSavedCents: both ? least.interestCents! - plan.interestCents! : null };
}

/** Write the whole setup into the budget, all or nothing. Returns the budget it belongs to. */
export async function finishSetup(tx: Tx, c: Caller, today: string): Promise<{ budgetId: string }> {
  requireEdit(c);
  const run = await openSetup(tx, c);
  if (!run) throw badInput("Start setup again.");
  let a = run.answers;
  for (const s of stepsFor(a)) a = cleanStep(s, a, today);
  const totals = await setupTotals(tx, a, today);
  if (!totals.reality.fits && !a.keepAnyway) throw badInput("This plan does not fit your pay yet. Go back to the reality check and pick what to change, or choose to keep it.");

  // A budget to write into: the open one, or a new one that starts from the last one's plan.
  const from = planMonth(today);
  if (!(await openBudgets(tx, from)).length) {
    const { budget, planned } = await plansOver(tx, [from]);
    const carry: Record<string, bigint> = {};
    if (budget) for (const x of await tx`SELECT id FROM categories WHERE active`) carry[x.id as string] = planned(x.id as string)[0]!;
    const year = Number(from.slice(0, 4));
    await activateBudget(tx, c, await createPersonalBudget(tx, c, { year, name: `Budget ${year}`, plans: carry }));
  }
  const gone = (had: string[], now: { ref: string | null }[]) => had.filter((id) => !now.some((x) => x.ref === id));
  const plans: { categoryId: string; cents: bigint }[] = [];

  // Pay.
  const before = await listIncomeSources(tx);
  for (const id of gone(a.had.incomes, a.incomes)) {
    const s = before.find((x) => x.id === id);
    if (!s) continue;
    await tx`UPDATE income_sources SET active = false WHERE id = ${id}`;
    await audit(tx, c, "income.stop", { type: "income", id }, { name: s.name, amountCents: s.amountCents }, null);
  }
  const incomeCats = new Set(before.filter((s) => a.had.incomes.includes(s.id)).map((s) => s.categoryId));
  for (const s of a.incomes) {
    const old = s.ref ? before.find((x) => x.id === s.ref) : undefined;
    const categoryId = old?.categoryId ?? (await ensureCategory(tx, c, { name: s.name, kind: "income" }));
    const v = { amount: big(s.amount), next: s.nextOn || null, usual: s.usual ? big(s.usual) : null, best: s.best ? big(s.best) : null };
    let id = old?.id;
    if (old) await tx`UPDATE income_sources SET name = ${s.name}, amount_cents = ${v.amount}, frequency = ${s.frequency}, next_on = ${v.next}, varies = ${s.varies}, usual_cents = ${v.usual}, best_cents = ${v.best} WHERE id = ${old.id}`;
    else {
      const [r] = await tx`INSERT INTO income_sources (tenant_id, category_id, name, amount_cents, frequency, next_on, varies, usual_cents, best_cents)
        VALUES (${c.tenantId}, ${categoryId}, ${s.name}, ${v.amount}, ${s.frequency}, ${v.next}, ${s.varies}, ${v.usual}, ${v.best}) RETURNING id`;
      id = r!.id as string;
    }
    incomeCats.add(categoryId);
    await audit(tx, c, old ? "income.update" : "income.create", { type: "income", id: id! }, old ? { amountCents: old.amountCents, frequency: old.frequency } : null, { name: s.name, amountCents: v.amount, frequency: s.frequency });
  }
  const live = await listIncomeSources(tx);
  for (const categoryId of incomeCats)
    plans.push({ categoryId, cents: live.filter((s) => s.categoryId === categoryId).reduce((t, s) => t + monthlyEquivalent(s.amountCents, s.varies ? "monthly" : s.frequency), 0n) });
  if (a.cash !== null) await setCashOnHand(tx, c, BigInt(a.cash), today);

  // Bills. Each new one gets its own category, so the plan reads like the list they typed.
  const bills = await listBills(tx, today);
  const billCats = new Set<string>();
  for (const id of gone(a.had.bills, a.bills)) {
    const b = bills.find((x) => x.id === id);
    if (!b) continue;
    billCats.add(b.categoryId);
    await stopBill(tx, c, id);
  }
  for (const b of a.bills) {
    const old = b.ref ? bills.find((x) => x.id === b.ref) : undefined;
    const paidBy = b.paidBy || null;
    if (old) {
      billCats.add(old.categoryId);
      const same = old.name === b.name && old.amountCents === big(b.amount) && old.frequency === b.frequency && (old.nextDue ?? old.startsOn) === b.nextOn && old.locked === b.locked && old.paidBy === paidBy;
      if (same) continue;
      if (old.locked) await setCommitmentLock(tx, c, old.id, false);
      await updateBill(tx, c, old.id, { name: b.name, categoryId: old.categoryId, amountCents: big(b.amount), frequency: b.frequency, startsOn: b.nextOn, endsOn: old.endsOn && old.endsOn >= b.nextOn ? old.endsOn : null, matchPayee: old.matchPayee, paidBy });
      if (b.locked) await setCommitmentLock(tx, c, old.id, true);
    } else {
      const categoryId = await ensureCategory(tx, c, { name: b.name, kind: "fixed_bill" });
      billCats.add(categoryId);
      await addBill(tx, c, { name: b.name, categoryId, amountCents: big(b.amount), frequency: b.frequency, startsOn: b.nextOn, paidBy }, { lock: b.locked });
    }
  }
  const nowBills = await listBills(tx, today);
  for (const categoryId of billCats) {
    const mine = nowBills.filter((b) => b.categoryId === categoryId);
    const sum = mine.reduce((t, b) => t + monthlyEquivalent(b.amountCents, b.frequency), 0n);
    const [cat] = await tx`SELECT kind FROM categories WHERE id = ${categoryId}`;
    if (cat?.kind !== "fixed_bill") {
      // A bill kept in an everyday category: the plan covers it, and is otherwise the person's own.
      const { budget, planned } = await plansOver(tx, [from]);
      if (budget && planned(categoryId)[0]! < sum) plans.push({ categoryId, cents: sum });
      continue;
    }
    // A bill not due every month is averaged over every month by a checkup, not only the months it posts.
    if (mine.some((b) => b.frequency === "quarterly" || b.frequency === "yearly")) await tx`UPDATE categories SET monthly_bill = true WHERE id = ${categoryId}`;
    plans.push({ categoryId, cents: sum });
  }

  // Everyday spending, and the line that is only for them. That line is never flexible, so a
  // checkup never trims it to balance the budget.
  const named = async (name: string) => ((await tx`SELECT id, kind FROM categories WHERE active AND lower(name) = lower(${name})`)[0] ?? null) as { id: string; kind: string } | null;
  for (const name of a.had.spending.filter((n) => !a.spending.some((s) => s.name.toLowerCase() === n.toLowerCase()))) {
    const cat = await named(name);
    if (cat) plans.push({ categoryId: cat.id, cents: 0n });
  }
  for (const s of a.spending) {
    const cat = await named(s.name);
    // A fixed bill category someone made by hand keeps its kind.
    const categoryId = cat?.kind === "fixed_bill" && !billCats.has(cat.id) ? cat.id : await ensureCategory(tx, c, { name: s.name, kind: "variable", flexible: s.flexible });
    plans.push({ categoryId, cents: big(s.amount) });
  }
  plans.push({ categoryId: await ensureCategory(tx, c, { name: PERSONAL_LINE, kind: "variable", flexible: false }), cents: big(a.personal) });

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
        const cat = await named(g.name);
        goalId = await createGoal(tx, c, { name: g.name, targetCents: big(g.target), targetDate: g.date, alreadySavedCents: big(g.saved), categoryId: cat && (cat.kind === "goal" || cat.kind === "savings") ? cat.id : null }, today);
      }
      const row = (await listGoals(tx, today)).find((x) => x.id === goalId)!;
      const monthly = row.pace.monthlyNeededCents ?? 0n;
      if (monthly > 0n && !row.schedule?.locked) await scheduleGoal(tx, c, goalId, today);
      plans.push({ categoryId: row.categoryId, cents: monthly });
    }
    if (g.why) await tx`INSERT INTO goal_whys (tenant_id, user_id, kind, goal_id, why) VALUES (${c.tenantId}, ${c.userId}, ${g.kind}, ${goalId}, ${g.why})`;
  }
  await setPlansFrom(tx, c, from, plans);

  // Debts, then the payoff choice, which adds its own line to the plan.
  for (const id of gone(a.had.debts, a.debts)) if ((await listDebts(tx)).some((d) => d.id === id)) await closeDebt(tx, c, id, "stopped", today);
  for (const d of a.debts) {
    const f = { name: d.name, kind: d.kind, balanceCents: big(d.balance), rateMilliPct: d.rate, minimumCents: big(d.minimum), dueOn: d.dueOn, pastDue: d.pastDue };
    if (d.ref && a.had.debts.includes(d.ref)) await updateDebt(tx, c, d.ref, f, today);
    else await addDebt(tx, c, f, today);
  }
  if (a.debts.length || (await debtPlan(tx))) await saveDebtPlan(tx, c, { order: a.order, extraCents: big(a.extra) }, today);

  // Dated changes ahead: simplest is to replace the ones this run listed.
  for (const id of a.had.changes) if ((await listPlannedChanges(tx)).some((x) => x.id === id)) await removePlannedChange(tx, c, id);
  for (const x of a.changes) await addPlannedChange(tx, c, { name: x.name, amountCents: BigInt(x.amount), startsOn: x.startsOn, endsOn: x.endsOn || null, once: x.once });

  // A payment missed before setup is owed now, on top of the next one.
  for (const b of a.bills) if (b.late) await addPlannedChange(tx, c, { name: `Past due: ${b.name}`.slice(0, 60).trim(), amountCents: -big(b.amount), startsOn: today, once: true });

  const budget = (await openBudgets(tx, from))[0]!;
  if (c.features.has("scheduled_reviews")) await setScheduledCheckups(tx, c, budget.id, { on: a.checkups, frequency: "monthly", runDay: a.runDay });
  if (c.features.has("alerts")) await setNoticePref(tx, c, "bill_reminders", a.reminders);

  await tx`UPDATE setup_runs SET finished_at = now(), step = 'review' WHERE id = ${run.id}`;
  await audit(tx, c, "setup.finish", { type: "budget", id: budget.id }, null, { situations: a.situations, fits: totals.reality.fits });
  await track(tx, c, "setup.finished", { outcome: totals.reality.fits ? "fits" : "kept" });
  return { budgetId: budget.id };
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

/** Bills marked past due the last time this person finished setup. */
export async function lateAtSetup(tx: Tx, c: Caller): Promise<{ name: string; amountCents: bigint }[]> {
  const [r] = await tx`SELECT answers FROM setup_runs WHERE user_id = ${c.userId} AND finished_at IS NOT NULL ORDER BY finished_at DESC LIMIT 1`;
  return ((r?.answers as Partial<SetupAnswers> | undefined)?.bills ?? []).filter((b) => b.late).map((b) => ({ name: b.name, amountCents: big(b.amount) }));
}

/** Whether this person has finished setup, for the home page. */
export async function setupState(tx: Tx, c: Caller): Promise<"none" | "open" | "done"> {
  const [r] = await tx`SELECT count(*) FILTER (WHERE finished_at IS NULL)::int AS open, count(*)::int AS n FROM setup_runs WHERE user_id = ${c.userId}`;
  return Number(r!.open) > 0 ? "open" : Number(r!.n) > 0 ? "done" : "none";
}

/** Full months with transactions in the last three, for what a checkup can say yet. */
export async function monthsOfHistory(tx: Tx, today: string): Promise<number> {
  const [r] = await tx`SELECT count(DISTINCT date_trunc('month', posted_date))::int AS n FROM transactions
    WHERE posted_date >= date_trunc('month', ${today}::date) - interval '3 months' AND posted_date < date_trunc('month', ${today}::date) AND NOT transfer AND NOT pending`;
  return Number(r!.n);
}
