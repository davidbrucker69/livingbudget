import type { Tx } from "@livingbudget/db";
import {
  addMonths,
  extraToFinishBy,
  minimumPaysDown,
  monthlyInterest,
  monthOf,
  runPayoff,
  type DebtInput,
  type Month,
  type PayoffOrder,
  type PayoffResult,
} from "@livingbudget/engine";
import { requireEdit, requireFeature, type Caller } from "./access.js";
import { audit, track } from "./audit.js";
import { addBill } from "./bills.js";
import { badInput, LbError, notFound } from "./errors.js";
import { checkAmount, monthDate, setPlansFrom } from "./plans.js";
import { createCategory, setCommitmentLock } from "./setup.js";

// Debts and the payoff plan. A debt has its own debt payment category and a locked monthly bill
// for its required payment, so the plan, reminders and checkups treat it like any other bill.
// Living Budget only plans: it never contacts a lender or moves money.

export const DEBT_KINDS = ["credit_card", "car", "student", "medical", "personal_loan", "mortgage", "tax", "other", "business_loan", "line_of_credit", "equipment", "cash_advance", "vendor"] as const;
export type DebtKind = (typeof DEBT_KINDS)[number];
export const EXTRA_CATEGORY = "Extra debt payment";
export const isPayoffOrder = (v: unknown): v is PayoffOrder => v === "smallest" || v === "highest_rate";

export interface DebtRow extends DebtInput {
  kind: DebtKind;
  categoryId: string;
  billId: string;
  balanceOn: string;
  startBalanceCents: bigint;
  /** A due date of the monthly payment; its day repeats each month. */
  dueOn: string;
  pastDue: boolean;
  /** False when the required payment does not cover the interest. */
  paysDown: boolean;
  /** Interest for a month at today's balance. */
  interestCents: bigint;
}

export interface DebtFields {
  name: string;
  kind: string;
  balanceCents: bigint;
  /** Thousandths of a percent a year. */
  rateMilliPct: number;
  minimumCents: bigint;
  dueOn: string;
  pastDue?: boolean;
}

/** A typed yearly rate ("24.99" or "24.99%") as thousandths of a percent, or null. */
export function parseRate(raw: string): number | null {
  const m = /^(\d{1,3})(?:\.(\d{1,3}))?\s*%?$/.exec(raw.trim());
  if (!m) return null;
  const v = Number(m[1]) * 1000 + Number((m[2] ?? "").padEnd(3, "0"));
  return v <= 200_000 ? v : null;
}

export function cleanDebt(d: DebtFields): DebtFields & { kind: DebtKind } {
  const name = d.name.trim();
  if (name.length < 1 || name.length > 60) throw badInput("Give each debt a name of 1 to 60 characters.");
  if (!(DEBT_KINDS as readonly string[]).includes(d.kind)) throw badInput("Pick a kind of debt.");
  checkAmount(d.balanceCents);
  if (d.balanceCents <= 0n) throw badInput(`Enter what you owe on ${name}.`);
  checkAmount(d.minimumCents);
  if (d.minimumCents <= 0n) throw badInput(`Enter the required monthly payment for ${name}.`);
  if (!Number.isInteger(d.rateMilliPct) || d.rateMilliPct < 0 || d.rateMilliPct > 200_000) throw badInput(`Enter the yearly rate for ${name}, like 24.99.`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.dueOn) || Number.isNaN(Date.parse(`${d.dueOn}T00:00:00Z`))) throw badInput(`Pick the next due date for ${name}.`);
  return { ...d, name, kind: d.kind as DebtKind, pastDue: !!d.pastDue };
}

/** Debts still being paid, largest balance first. */
export async function listDebts(tx: Tx): Promise<DebtRow[]> {
  const rows = await tx`SELECT d.id, d.name, d.kind, d.category_id, d.bill_id, d.balance_cents, to_char(d.balance_on, 'YYYY-MM-DD') AS balance_on,
      d.start_balance_cents, d.rate_milli_pct, d.past_due, b.amount_cents AS minimum, to_char(b.starts_on, 'YYYY-MM-DD') AS due_on
    FROM debts d JOIN commitments b ON b.id = d.bill_id WHERE d.status = 'active' ORDER BY d.balance_cents DESC, d.name, d.id`;
  return rows.map((r) => {
    const base = {
      id: r.id as string,
      name: r.name as string,
      balanceCents: r.balance_cents as bigint,
      rateMilliPct: Number(r.rate_milli_pct),
      minimumCents: r.minimum as bigint,
    };
    return {
      ...base,
      kind: r.kind as DebtKind,
      categoryId: r.category_id as string,
      billId: r.bill_id as string,
      balanceOn: r.balance_on as string,
      startBalanceCents: r.start_balance_cents as bigint,
      dueOn: r.due_on as string,
      pastDue: r.past_due as boolean,
      paysDown: minimumPaysDown(base),
      interestCents: monthlyInterest(base.balanceCents, base.rateMilliPct),
    };
  });
}

/** An active category by name when it is the right kind and free to use, or a new one. */
export async function ensureCategory(tx: Tx, c: Caller, input: { name: string; kind: Parameters<typeof createCategory>[2]["kind"]; flexible?: boolean }): Promise<string> {
  const [same] = await tx`SELECT id, kind, flexible FROM categories WHERE active AND lower(name) = lower(${input.name.trim()})`;
  if (!same) return createCategory(tx, c, input);
  if (same.kind !== input.kind) throw new LbError("CONFLICT", `You already have a different kind of category named ${input.name.trim()}. Use another name here.`);
  if (input.kind === "variable" && input.flexible !== undefined && same.flexible !== input.flexible) {
    await tx`UPDATE categories SET flexible = ${input.flexible} WHERE id = ${same.id as string}`;
    await audit(tx, c, "category.update", { type: "category", id: same.id as string }, { flexible: same.flexible }, { flexible: input.flexible });
  }
  return same.id as string;
}

async function openDebt(tx: Tx, id: string): Promise<DebtRow> {
  const d = (await listDebts(tx)).find((x) => x.id === id);
  if (!d) throw notFound("That debt");
  return d;
}

/** Record a debt. Its required payment becomes a locked monthly bill in its own category. */
export async function addDebt(tx: Tx, c: Caller, input: DebtFields, today: string): Promise<string> {
  requireEdit(c);
  const v = cleanDebt(input);
  const categoryId = await ensureCategory(tx, c, { name: v.name, kind: "debt_payment" });
  const [open] = await tx`SELECT id FROM debts WHERE category_id = ${categoryId} AND status = 'active'`;
  if (open) throw new LbError("CONFLICT", `There is already a debt named ${v.name}.`);
  const billId = await addBill(tx, c, { name: v.name, categoryId, amountCents: v.minimumCents, frequency: "monthly", startsOn: v.dueOn }, { lock: true });
  const [r] = await tx`INSERT INTO debts (tenant_id, category_id, bill_id, name, kind, balance_cents, balance_on, start_balance_cents, rate_milli_pct, past_due, created_by)
    VALUES (${c.tenantId}, ${categoryId}, ${billId}, ${v.name}, ${v.kind}, ${v.balanceCents}, ${today}, ${v.balanceCents}, ${v.rateMilliPct}, ${v.pastDue ?? false}, ${c.userId}) RETURNING id`;
  const id = r!.id as string;
  await audit(tx, c, "debt.create", { type: "debt", id }, null, { name: v.name, balanceCents: v.balanceCents, rateMilliPct: v.rateMilliPct, minimumCents: v.minimumCents });
  await track(tx, c, "debt.created", { kind: v.kind });
  await setPlansFrom(tx, c, monthOf(today), [{ categoryId, cents: v.minimumCents }]);
  return id;
}

/**
 * Default chosen here: a balance changed on the day the debt was added, before any other, is a
 * typing fix, not a payment. The starting balance moves with it, so it never reads as progress.
 */
const startAfter = (d: DebtRow, balanceCents: bigint, today: string): bigint => (d.balanceOn === today && d.balanceCents === d.startBalanceCents ? balanceCents : d.startBalanceCents);

/** Change a debt. A new balance is dated today; the bill and the plan follow the payment. */
export async function updateDebt(tx: Tx, c: Caller, id: string, input: DebtFields, today: string): Promise<void> {
  requireEdit(c);
  const v = cleanDebt(input);
  const before = await openDebt(tx, id);
  const [lock] = await tx`SELECT locked FROM commitments WHERE id = ${before.billId}`;
  const moved = v.minimumCents !== before.minimumCents || v.dueOn !== before.dueOn || v.name !== before.name;
  if (moved) {
    // The person is changing their own payment here, so the lock steps aside and comes back.
    if (lock?.locked) await setCommitmentLock(tx, c, before.billId, false);
    await tx`UPDATE commitments SET name = ${v.name}, amount_cents = ${v.minimumCents}, starts_on = ${v.dueOn} WHERE id = ${before.billId}`;
    if (lock?.locked) await setCommitmentLock(tx, c, before.billId, true);
  }
  if (v.name !== before.name) {
    const [same] = await tx`SELECT id FROM categories WHERE active AND lower(name) = lower(${v.name}) AND id <> ${before.categoryId}`;
    if (same) throw new LbError("CONFLICT", `There is already a category named ${v.name}.`);
    await tx`UPDATE categories SET name = ${v.name} WHERE id = ${before.categoryId}`;
  }
  await tx`UPDATE debts SET name = ${v.name}, kind = ${v.kind}, rate_milli_pct = ${v.rateMilliPct}, past_due = ${v.pastDue ?? false},
      balance_cents = ${v.balanceCents}, start_balance_cents = ${startAfter(before, v.balanceCents, today)}, balance_on = ${v.balanceCents === before.balanceCents ? before.balanceOn : today} WHERE id = ${id}`;
  await audit(tx, c, "debt.update", { type: "debt", id },
    { name: before.name, balanceCents: before.balanceCents, rateMilliPct: before.rateMilliPct, minimumCents: before.minimumCents },
    { name: v.name, balanceCents: v.balanceCents, rateMilliPct: v.rateMilliPct, minimumCents: v.minimumCents });
  if (v.minimumCents !== before.minimumCents) await setPlansFrom(tx, c, monthOf(today), [{ categoryId: before.categoryId, cents: v.minimumCents }]);
}

/** Record today's balance, from a statement. The payoff date follows it. */
export async function updateDebtBalance(tx: Tx, c: Caller, id: string, balanceCents: bigint, today: string): Promise<void> {
  requireEdit(c);
  checkAmount(balanceCents);
  if (balanceCents === 0n) return closeDebt(tx, c, id, "paid", today);
  const before = await openDebt(tx, id);
  await tx`UPDATE debts SET balance_cents = ${balanceCents}, start_balance_cents = ${startAfter(before, balanceCents, today)}, balance_on = ${today} WHERE id = ${id}`;
  await audit(tx, c, "debt.balance", { type: "debt", id }, { balanceCents: before.balanceCents }, { balanceCents });
}

/**
 * A debt is paid off, or no longer tracked. Its bill ends and its plan goes to zero from next
 * month. When it is paid off and others remain, its payment moves to the extra for the next one,
 * which is how the payoff was worked out.
 */
export async function closeDebt(tx: Tx, c: Caller, id: string, status: "paid" | "stopped", today: string): Promise<void> {
  requireEdit(c);
  const d = await openDebt(tx, id);
  await tx`UPDATE debts SET status = ${status}, past_due = false, balance_cents = ${status === "paid" ? 0n : d.balanceCents}, balance_on = ${today} WHERE id = ${id}`;
  await tx`UPDATE commitments SET active = false, locked = false, locked_by = NULL, locked_at = NULL WHERE id = ${d.billId}`;
  await audit(tx, c, status === "paid" ? "debt.paid" : "debt.stop", { type: "debt", id }, { balanceCents: d.balanceCents }, { status });
  if (status === "paid") await track(tx, c, "debt.paid", { kind: d.kind });
  const next = addMonths(monthOf(today), 1);
  await setPlansFrom(tx, c, next, [{ categoryId: d.categoryId, cents: 0n }]);
  const plan = await debtPlan(tx);
  const others = await listDebts(tx);
  if (plan && status === "paid" && others.length) await writeDebtPlan(tx, c, plan.order, plan.extraCents + d.minimumCents, today, next);
  else if (plan && !others.length) await writeDebtPlan(tx, c, plan.order, 0n, today, next);
}

export interface DebtPlan {
  order: PayoffOrder;
  extraCents: bigint;
  categoryId: string | null;
  /** The payoff month shown when the plan was last saved. */
  payoffMonth: Month | null;
}

export async function debtPlan(tx: Tx): Promise<DebtPlan | null> {
  const [r] = await tx`SELECT payoff_order, extra_cents, category_id, to_char(payoff_month, 'YYYY-MM') AS m FROM debt_plans`;
  return r ? { order: r.payoff_order as PayoffOrder, extraCents: r.extra_cents as bigint, categoryId: (r.category_id as string | null) ?? null, payoffMonth: (r.m as string | null) ?? null } : null;
}

async function writeDebtPlan(tx: Tx, c: Caller, order: PayoffOrder, extraCents: bigint, today: string, from: Month): Promise<void> {
  const before = await debtPlan(tx);
  const debts = await listDebts(tx);
  let categoryId = before?.categoryId ?? null;
  if (!categoryId && extraCents > 0n) categoryId = await ensureCategory(tx, c, { name: EXTRA_CATEGORY, kind: "debt_payment" });
  const r = runPayoff({ debts, order, extraCents, startMonth: payoffStart(today) });
  await tx`INSERT INTO debt_plans (tenant_id, payoff_order, extra_cents, category_id, payoff_month, updated_by)
    VALUES (${c.tenantId}, ${order}, ${extraCents}, ${categoryId}, ${r.payoffMonth ? monthDate(r.payoffMonth) : null}, ${c.userId})
    ON CONFLICT (tenant_id) DO UPDATE SET payoff_order = EXCLUDED.payoff_order, extra_cents = EXCLUDED.extra_cents, category_id = EXCLUDED.category_id,
      payoff_month = EXCLUDED.payoff_month, updated_by = EXCLUDED.updated_by, updated_at = now()`;
  await audit(tx, c, "debt.plan", { type: "tenant", id: c.tenantId }, before, { order, extraCents, payoffMonth: r.payoffMonth });
  if (categoryId) await setPlansFrom(tx, c, from, [{ categoryId, cents: extraCents }]);
}

/** Save the payoff order and the extra each month. The extra goes into the plan as its own line. */
export async function saveDebtPlan(tx: Tx, c: Caller, input: { order: string; extraCents: bigint }, today: string): Promise<void> {
  requireEdit(c);
  if (!isPayoffOrder(input.order)) throw badInput("Pick which debt to pay first.");
  checkAmount(input.extraCents);
  await writeDebtPlan(tx, c, input.order, input.extraCents, today, monthOf(today));
}

/** Default chosen here: this month's payments are already under way, so a payoff starts next month. */
export const payoffStart = (today: string): Month => addMonths(monthOf(today), 1);

export interface PayoffView {
  debts: DebtRow[];
  plan: DebtPlan;
  /** Every debt gets only its minimum and nothing rolls over. */
  minimumsOnly: PayoffResult;
  smallest: PayoffResult;
  highestRate: PayoffResult;
  /** The saved order. */
  chosen: PayoffResult;
  /** Set when the date is later than the one saved with the plan: what it takes to get back. */
  moved: { from: Month; to: Month | null; extraToReturnCents: bigint | null } | null;
}

/** The debt-free month with the saved plan, on every plan. Null: no debts, or not at this pace. */
export async function debtFreeMonth(tx: Tx, today: string): Promise<Month | null> {
  const debts = await listDebts(tx);
  if (!debts.length) return null;
  const saved = await debtPlan(tx);
  return runPayoff({ debts, order: saved?.order ?? "smallest", extraCents: saved?.extraCents ?? 0n, startMonth: payoffStart(today) }).payoffMonth;
}

/** The payoff side by side, with the saved plan or with an order and extra being tried. */
export async function payoffView(tx: Tx, c: Caller, today: string, attempt: { order?: PayoffOrder; extraCents?: bigint } = {}): Promise<PayoffView> {
  requireFeature(c, "payoff_forecast");
  const debts = await listDebts(tx);
  const saved = (await debtPlan(tx)) ?? { order: "smallest" as const, extraCents: 0n, categoryId: null, payoffMonth: null };
  if (attempt.extraCents !== undefined) checkAmount(attempt.extraCents);
  const plan = { ...saved, order: attempt.order ?? saved.order, extraCents: attempt.extraCents ?? saved.extraCents };
  const startMonth = payoffStart(today);
  const run = (order: PayoffOrder) => runPayoff({ debts, order, extraCents: plan.extraCents, startMonth });
  const smallest = run("smallest");
  const highestRate = run("highest_rate");
  const chosen = plan.order === "smallest" ? smallest : highestRate;
  const trying = attempt.order !== undefined || attempt.extraCents !== undefined;
  const late = !trying && debts.length > 0 && saved.payoffMonth !== null && (chosen.payoffMonth === null || chosen.payoffMonth > saved.payoffMonth);
  return {
    debts,
    plan,
    minimumsOnly: runPayoff({ debts, order: plan.order, extraCents: 0n, startMonth, rollOver: false }),
    smallest,
    highestRate,
    chosen,
    moved: late ? { from: saved.payoffMonth!, to: chosen.payoffMonth, extraToReturnCents: extraToFinishBy({ debts, order: plan.order, startMonth }, saved.payoffMonth!) } : null,
  };
}
