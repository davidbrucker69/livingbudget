import { ceilTo, Fraction, roundHalfUp, type Cents } from "@livingbudget/money";

// Savings goals: how far along a goal is, what it needs each month to land on its date, and
// when it lands at the pace of the last few months. Pure: callers pass today and the figures.

export type GoalStatus = "reached" | "on_track" | "behind" | "no_date";

export interface GoalPaceInput {
  targetCents: Cents;
  savedCents: Cents;
  /** YYYY-MM-DD, the household's date. */
  today: string;
  /** YYYY-MM-DD or null for a goal with no date. */
  targetDate: string | null;
  /** Money put toward the goal in each of the last full months (oldest first). */
  recentMonthlyCents: readonly Cents[];
}

export interface GoalPace {
  remainingCents: Cents;
  /** Saved as a whole percent of target, rounded down, at most 100. */
  pct: number;
  /** Calendar months from this month to the target month, at least 1; null with no date. */
  monthsLeft: number | null;
  /** Remaining / monthsLeft, rounded up to the cent so the goal is not missed by a cent. */
  monthlyNeededCents: Cents | null;
  /** Average of the recent months, rounded half up once. */
  paceCents: Cents;
  /** YYYY-MM the goal lands at the recent pace, or null when the pace is zero. */
  projectedMonth: string | null;
  status: GoalStatus;
}

const monthIndex = (iso: string) => Number(iso.slice(0, 4)) * 12 + Number(iso.slice(5, 7)) - 1;
const monthOf = (idx: number) => `${String(Math.floor(idx / 12)).padStart(4, "0")}-${String((idx % 12) + 1).padStart(2, "0")}`;

/**
 * Defaults chosen here: months left counts calendar months from this month to the target
 * month (December to June is 6), never under 1; the pace is the average of the months given
 * (the caller passes the last 3 full months); on track means the pace covers what is needed.
 */
export function goalPace(g: GoalPaceInput): GoalPace {
  const remaining = g.targetCents > g.savedCents ? g.targetCents - g.savedCents : 0n;
  const pct = g.targetCents <= 0n || g.savedCents <= 0n ? 0 : Math.min(100, Number((g.savedCents * 100n) / g.targetCents));
  const n = g.recentMonthlyCents.length;
  const pace = n ? roundHalfUp(new Fraction(g.recentMonthlyCents.reduce((a, b) => a + b, 0n), BigInt(n)), 1n) : 0n;
  const paceUsed = pace > 0n ? pace : 0n;
  const now = monthIndex(g.today);
  const projectedMonth = remaining === 0n ? monthOf(now) : paceUsed > 0n ? monthOf(now + Number(ceilTo(new Fraction(remaining, paceUsed), 1n))) : null;
  if (remaining === 0n) return { remainingCents: 0n, pct, monthsLeft: g.targetDate ? Math.max(1, monthIndex(g.targetDate) - now) : null, monthlyNeededCents: g.targetDate ? 0n : null, paceCents: pace, projectedMonth, status: "reached" };
  if (!g.targetDate) return { remainingCents: remaining, pct, monthsLeft: null, monthlyNeededCents: null, paceCents: pace, projectedMonth, status: "no_date" };
  const monthsLeft = Math.max(1, monthIndex(g.targetDate) - now);
  const needed = ceilTo(new Fraction(remaining, BigInt(monthsLeft)), 1n);
  return { remainingCents: remaining, pct, monthsLeft, monthlyNeededCents: needed, paceCents: pace, projectedMonth, status: paceUsed >= needed ? "on_track" : "behind" };
}
