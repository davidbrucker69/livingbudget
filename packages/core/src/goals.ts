import type { Tx } from "@livingbudget/db";
import { addMonths, goalPace, monthOf, type GoalPace, type Month } from "@livingbudget/engine";
import { requireEdit, type Caller } from "./access.js";
import { audit } from "./audit.js";
import { badInput, LbError } from "./errors.js";
import { checkAmount } from "./plans.js";
import { createCategory } from "./setup.js";

// Savings goals (spec: goal categories and goal contribution schedules). A goal puts a target
// on a savings or goal category. Saved = what was saved at the start + money put toward it in
// its category since then + amounts recorded by hand. The math is the engine's goalPace.

export const PACE_MONTHS = 3;

export interface GoalRow {
  id: string;
  name: string;
  categoryId: string;
  category: string;
  targetCents: bigint;
  targetDate: string | null;
  startSavedCents: bigint;
  startedOn: string;
  status: "active" | "reached" | "stopped";
  savedCents: bigint;
  /** Put toward it this month so far. */
  monthCents: bigint;
  pace: GoalPace;
  /** Full months since the start that the pace is taken over (0 to 3). */
  paceMonths: number;
  schedule: { id: string; amountCents: bigint; locked: boolean } | null;
}

export interface GoalInput {
  name: string;
  targetCents: bigint;
  targetDate?: string | null;
  alreadySavedCents?: bigint;
  /** An existing savings or goal category; without one a goal category of the same name is made. */
  categoryId?: string | null;
}

const isoDate = (v: string, what: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(`${v}T00:00:00Z`))) throw badInput(`Pick ${what}.`);
  return v;
};

function clean(input: GoalInput, today: string) {
  const name = input.name.trim();
  if (name.length < 1 || name.length > 80) throw badInput("Use a name of 1 to 80 characters.");
  checkAmount(input.targetCents);
  if (input.targetCents <= 0n) throw badInput("Enter a target above zero.");
  const start = input.alreadySavedCents ?? 0n;
  checkAmount(start);
  const targetDate = input.targetDate ? isoDate(input.targetDate, "a target date") : null;
  if (targetDate && targetDate < today) throw badInput("Pick a target date from today on.");
  return { name, targetCents: input.targetCents, targetDate, start };
}

async function goalCategory(tx: Tx, id: string) {
  const [cat] = await tx`SELECT id, kind FROM categories WHERE id = ${id} AND active`;
  if (!cat || (cat.kind !== "savings" && cat.kind !== "goal")) throw badInput("Pick a savings or goal category.");
}

/** Money put toward each goal category, per month, from `from` on (transactions and hand-recorded amounts). */
async function contributions(tx: Tx, goals: { id: string; categoryId: string; startedOn: string }[]) {
  const out = new Map<string, Map<string, bigint>>();
  for (const g of goals) {
    const m = new Map<string, bigint>();
    const rows = await tx`SELECT to_char(posted_date, 'YYYY-MM') AS m, sum(-amount_cents)::bigint AS s FROM transactions
      WHERE category_id = ${g.categoryId} AND posted_date >= ${g.startedOn} AND NOT pending AND NOT transfer GROUP BY 1`;
    for (const r of rows) m.set(r.m as string, (m.get(r.m as string) ?? 0n) + BigInt(r.s as string | bigint));
    const adj = await tx`SELECT to_char(on_date, 'YYYY-MM') AS m, sum(amount_cents)::bigint AS s FROM goal_adjustments WHERE goal_id = ${g.id} GROUP BY 1`;
    for (const r of adj) m.set(r.m as string, (m.get(r.m as string) ?? 0n) + BigInt(r.s as string | bigint));
    out.set(g.id, m);
  }
  return out;
}

/** Goals that are not stopped (or all, with `all`), with what is saved and the pace. */
export async function listGoals(tx: Tx, today: string, opts: { all?: boolean } = {}): Promise<GoalRow[]> {
  const rows = await tx`SELECT g.id, g.name, g.category_id, c.name AS category, g.target_cents, to_char(g.target_date, 'YYYY-MM-DD') AS target_date,
      g.start_saved_cents, to_char(g.started_on, 'YYYY-MM-DD') AS started_on, g.status, g.schedule_id, s.amount_cents AS s_amount, s.locked AS s_locked, s.active AS s_active
    FROM savings_goals g JOIN categories c ON c.id = g.category_id LEFT JOIN commitments s ON s.id = g.schedule_id
    WHERE ${opts.all ?? false} OR g.status <> 'stopped' ORDER BY g.status, g.target_date NULLS LAST, g.name, g.id`;
  const goals = rows.map((r) => ({ id: r.id as string, categoryId: r.category_id as string, startedOn: r.started_on as string }));
  const per = await contributions(tx, goals);
  const thisMonth = monthOf(today);
  const recentMonths = [3, 2, 1].map((n) => addMonths(thisMonth, -n));
  return rows.map((r) => {
    const m = per.get(r.id as string)!;
    const start = r.start_saved_cents as bigint;
    const saved = start + [...m.values()].reduce((a, b) => a + b, 0n);
    // The pace counts only full months since the goal started.
    const startedMonth = monthOf(r.started_on as string);
    const recent = recentMonths.filter((mm) => mm > startedMonth || (mm === startedMonth && (r.started_on as string).endsWith("-01"))).map((mm) => m.get(mm) ?? 0n);
    return {
      id: r.id as string,
      name: r.name as string,
      categoryId: r.category_id as string,
      category: r.category as string,
      targetCents: r.target_cents as bigint,
      targetDate: (r.target_date as string | null) ?? null,
      startSavedCents: start,
      startedOn: r.started_on as string,
      status: r.status as GoalRow["status"],
      savedCents: saved,
      monthCents: m.get(thisMonth) ?? 0n,
      paceMonths: recent.length,
      pace: goalPace({ targetCents: r.target_cents as bigint, savedCents: saved, today, targetDate: (r.target_date as string | null) ?? null, recentMonthlyCents: recent }),
      schedule: r.schedule_id && r.s_active ? { id: r.schedule_id as string, amountCents: r.s_amount as bigint, locked: r.s_locked as boolean } : null,
    };
  });
}

export async function createGoal(tx: Tx, c: Caller, input: GoalInput, today: string): Promise<string> {
  requireEdit(c);
  const v = clean(input, today);
  let categoryId = input.categoryId || null;
  if (categoryId) await goalCategory(tx, categoryId);
  else categoryId = await createCategory(tx, c, { name: v.name.slice(0, 60), kind: "goal" });
  const [open] = await tx`SELECT id FROM savings_goals WHERE category_id = ${categoryId} AND status <> 'stopped'`;
  if (open) throw new LbError("CONFLICT", "That category already has a goal.");
  const [g] = await tx`INSERT INTO savings_goals (tenant_id, category_id, name, target_cents, target_date, start_saved_cents, started_on, created_by)
    VALUES (${c.tenantId}, ${categoryId}, ${v.name}, ${v.targetCents}, ${v.targetDate}, ${v.start}, ${today}, ${c.userId}) RETURNING id`;
  const id = g!.id as string;
  await audit(tx, c, "goal.create", { type: "goal", id }, null, { name: v.name, targetCents: String(v.targetCents), targetDate: v.targetDate });
  return id;
}

async function openGoal(tx: Tx, id: string) {
  const [g] = await tx`SELECT id, name, target_cents, target_date, start_saved_cents, status, schedule_id FROM savings_goals WHERE id = ${id} AND status <> 'stopped'`;
  if (!g) throw badInput("That goal was not found.");
  return g;
}

export async function updateGoal(tx: Tx, c: Caller, id: string, input: Omit<GoalInput, "categoryId">, today: string): Promise<void> {
  requireEdit(c);
  const v = clean(input, today);
  const before = await openGoal(tx, id);
  await tx`UPDATE savings_goals SET name = ${v.name}, target_cents = ${v.targetCents}, target_date = ${v.targetDate}, start_saved_cents = ${v.start} WHERE id = ${id}`;
  await audit(tx, c, "goal.update", { type: "goal", id },
    { name: before.name, targetCents: String(before.target_cents), startSavedCents: String(before.start_saved_cents) },
    { name: v.name, targetCents: String(v.targetCents), targetDate: v.targetDate, startSavedCents: String(v.start) });
}

/** Record money put toward (or taken from, when negative) a goal outside its category. */
export async function adjustGoal(tx: Tx, c: Caller, id: string, amountCents: bigint, today: string, note?: string | null): Promise<void> {
  requireEdit(c);
  await openGoal(tx, id);
  if (amountCents === 0n) throw badInput("Enter an amount.");
  checkAmount(amountCents < 0n ? -amountCents : amountCents);
  const n = note?.trim() ? note.trim().slice(0, 200) : null;
  await tx`INSERT INTO goal_adjustments (tenant_id, goal_id, amount_cents, on_date, note, created_by) VALUES (${c.tenantId}, ${id}, ${amountCents}, ${today}, ${n}, ${c.userId})`;
  await audit(tx, c, "goal.adjust", { type: "goal", id }, null, { amountCents: String(amountCents) });
}

/**
 * Set the goal's monthly schedule to what it needs each month (the engine's figure), from the
 * first of next month to the target date. A locked schedule is not changed.
 */
export async function scheduleGoal(tx: Tx, c: Caller, id: string, today: string): Promise<bigint> {
  requireEdit(c);
  const g = (await listGoals(tx, today)).find((x) => x.id === id);
  if (!g || g.status === "stopped") throw badInput("That goal was not found.");
  if (!g.targetDate) throw badInput("Give the goal a target date first.");
  const amount = g.pace.monthlyNeededCents ?? 0n;
  if (amount <= 0n) throw badInput("This goal needs nothing more.");
  const startsOn = `${addMonths(monthOf(today) as Month, 1)}-01`;
  const endsOn = g.targetDate < startsOn ? startsOn : g.targetDate;
  if (g.schedule) {
    if (g.schedule.locked) throw badInput("This goal's schedule is locked. Unlock it on the budget first.");
    await tx`UPDATE commitments SET amount_cents = ${amount}, starts_on = ${startsOn}, ends_on = ${endsOn} WHERE id = ${g.schedule.id}`;
  } else {
    const [s] = await tx`INSERT INTO commitments (tenant_id, category_id, name, kind, amount_cents, frequency, starts_on, ends_on, locked)
      VALUES (${c.tenantId}, ${g.categoryId}, ${g.name}, 'goal_schedule', ${amount}, 'monthly', ${startsOn}, ${endsOn}, false) RETURNING id`;
    await tx`UPDATE savings_goals SET schedule_id = ${s!.id as string} WHERE id = ${id}`;
  }
  await audit(tx, c, "goal.schedule", { type: "goal", id }, g.schedule ? { amountCents: String(g.schedule.amountCents) } : null, { amountCents: String(amount), startsOn, endsOn });
  return amount;
}

/** Mark reached, or stop. Either ends the monthly schedule; the category and history stay. */
export async function closeGoal(tx: Tx, c: Caller, id: string, status: "reached" | "stopped"): Promise<void> {
  requireEdit(c);
  const g = await openGoal(tx, id);
  await tx`UPDATE savings_goals SET status = ${status} WHERE id = ${id}`;
  if (g.schedule_id) await tx`UPDATE commitments SET active = false, locked = false, locked_by = NULL, locked_at = NULL WHERE id = ${g.schedule_id as string}`;
  await audit(tx, c, status === "reached" ? "goal.reached" : "goal.stop", { type: "goal", id }, { status: g.status }, { status });
}
