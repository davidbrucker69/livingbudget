import { Fraction, roundHalfUp, type Cents } from "@livingbudget/money";
import type { Month } from "../types.js";
import { addMonths, monthDiff } from "../months.js";

// Debt payoff: what happens to a set of debts month by month under a payoff order and an extra
// amount. Pure: callers pass the first month and the figures.

/** Smallest balance first, or highest interest rate first. */
export type PayoffOrder = "smallest" | "highest_rate";

export interface DebtInput {
  id: string;
  name: string;
  balanceCents: Cents;
  /** Yearly rate in thousandths of a percent: 24.99% is 24990. */
  rateMilliPct: number;
  /** The required payment each month. */
  minimumCents: Cents;
}

export interface PayoffInput {
  debts: readonly DebtInput[];
  order: PayoffOrder;
  /** Paid each month on top of the minimums. */
  extraCents: Cents;
  startMonth: Month;
  /** False: every debt gets only its own minimum, and a paid off debt's payment stops. */
  rollOver?: boolean;
}

export interface PayoffMonth {
  month: Month;
  /** Paid to each debt this month, by debt id. */
  payments: Record<string, Cents>;
  paidCents: Cents;
  interestCents: Cents;
  /** Everything still owed after this month's payments. */
  leftCents: Cents;
}

export interface PayoffResult {
  /** The month the last debt is paid off, or null when it never is at these payments. */
  payoffMonth: Month | null;
  /** Months of payments, 0 with nothing owed; null when it never ends. */
  months: number | null;
  /** Interest until the debts are gone; null when they never are. */
  interestCents: Cents | null;
  debts: { id: string; payoffMonth: Month | null }[];
  schedule: PayoffMonth[];
}

/** Default chosen here: past 50 years a payoff counts as never. */
export const MAX_PAYOFF_MONTHS = 600;

/** One month's interest. Each statement is a real bill, so it is rounded half up to the cent once. */
export const monthlyInterest = (balance: Cents, rateMilliPct: number): Cents =>
  roundHalfUp(new Fraction(balance * BigInt(rateMilliPct), 1_200_000n), 1n);

/** False when the minimum does not even cover the interest, so the debt never goes down. */
export const minimumPaysDown = (d: DebtInput): boolean => d.balanceCents <= 0n || d.minimumCents > monthlyInterest(d.balanceCents, d.rateMilliPct);

/** The debts in the order extra money goes to them. Ties: the other measure, then the id. */
export function payoffOrder(debts: readonly DebtInput[], order: PayoffOrder): DebtInput[] {
  const bal = (a: DebtInput, b: DebtInput) => (a.balanceCents < b.balanceCents ? -1 : a.balanceCents > b.balanceCents ? 1 : 0);
  const rate = (a: DebtInput, b: DebtInput) => b.rateMilliPct - a.rateMilliPct;
  const id = (a: DebtInput, b: DebtInput) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  return [...debts].sort((a, b) => (order === "smallest" ? bal(a, b) || rate(a, b) : rate(a, b) || bal(a, b)) || id(a, b));
}

/**
 * Run the debts to zero. Each month: interest is added, every debt gets its minimum, and
 * whatever is left of the fixed monthly total goes to the debts in order. A paid off debt's
 * payment moves to the next one.
 * Defaults chosen here: the order is set once from the starting balances, no new charges are
 * added, and the minimums stay as entered.
 */
export function runPayoff(input: PayoffInput): PayoffResult {
  const rollOver = input.rollOver ?? true;
  const list = payoffOrder(input.debts.filter((d) => d.balanceCents > 0n), input.order);
  const left = new Map(list.map((d) => [d.id, d.balanceCents]));
  const done = new Map<string, Month>();
  const total = list.reduce((a, d) => a + d.minimumCents, 0n) + (rollOver ? input.extraCents : 0n);
  const schedule: PayoffMonth[] = [];
  let interestAll = 0n;
  for (let i = 0; i < MAX_PAYOFF_MONTHS && done.size < list.length; i++) {
    const month = addMonths(input.startMonth, i);
    const payments: Record<string, Cents> = {};
    let interest = 0n;
    let pool = total;
    for (const d of list) {
      const b = left.get(d.id)!;
      if (b <= 0n) continue;
      const add = monthlyInterest(b, d.rateMilliPct);
      interest += add;
      const owed = b + add;
      const pay = d.minimumCents < owed ? d.minimumCents : owed;
      payments[d.id] = pay;
      pool -= pay;
      left.set(d.id, owed - pay);
    }
    if (rollOver) {
      for (const d of list) {
        if (pool <= 0n) break;
        const b = left.get(d.id)!;
        if (b <= 0n) continue;
        const pay = pool < b ? pool : b;
        payments[d.id] = (payments[d.id] ?? 0n) + pay;
        pool -= pay;
        left.set(d.id, b - pay);
      }
    }
    for (const d of list) if (left.get(d.id)! === 0n && !done.has(d.id)) done.set(d.id, month);
    interestAll += interest;
    schedule.push({
      month,
      payments,
      paidCents: Object.values(payments).reduce((a, b) => a + b, 0n),
      interestCents: interest,
      leftCents: [...left.values()].reduce((a, b) => a + b, 0n),
    });
  }
  const all = done.size === list.length;
  return {
    payoffMonth: all && schedule.length ? schedule[schedule.length - 1]!.month : null,
    months: all ? schedule.length : null,
    interestCents: all ? interestAll : null,
    debts: input.debts.map((d) => ({ id: d.id, payoffMonth: done.get(d.id) ?? null })),
    schedule,
  };
}

/**
 * The smallest whole-dollar extra that has every debt gone by a month, or null when the month
 * is before the payments start.
 */
export function extraToFinishBy(input: Omit<PayoffInput, "extraCents" | "rollOver">, by: Month): Cents | null {
  const most = monthDiff(input.startMonth, by) + 1;
  if (most < 1) return null;
  const ok = (extra: Cents) => {
    const r = runPayoff({ ...input, extraCents: extra });
    return r.months !== null && r.months <= most;
  };
  if (ok(0n)) return 0n;
  // Paying everything owed plus a month's interest in the first month always finishes.
  let hi = input.debts.reduce((a, d) => a + d.balanceCents + monthlyInterest(d.balanceCents, d.rateMilliPct), 0n) / 100n + 1n;
  let lo = 0n;
  while (hi - lo > 1n) {
    const mid = (lo + hi) / 2n;
    if (ok(mid * 100n)) hi = mid;
    else lo = mid;
  }
  return hi * 100n;
}
