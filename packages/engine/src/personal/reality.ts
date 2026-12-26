import { ceilTo, floorTo, Fraction, type Cents } from "@livingbudget/money";
import { PERSONAL_DEFAULTS } from "./params.js";

// The reality check: do the goals fit what is left each month, and if not, what would make them
// fit. Pure. It only offers choices; a person makes them.

export interface RealityGoal {
  id: string;
  /** What the goal still needs in all. */
  remainingCents: Cents;
  monthsLeft: number;
}

export interface RealityInput {
  incomeCents: Cents;
  billsCents: Cents;
  debtMinimumsCents: Cents;
  spending: readonly { id: string; amountCents: Cents; flexible: boolean }[];
  /** Guilt-free money. Never offered as a place to trim. */
  personalCents: Cents;
  /** Anything else already in the plan. */
  otherCents?: Cents;
  goals: readonly RealityGoal[];
  extraDebtCents: Cents;
}

export interface RealityOption {
  id: string;
  monthlyCents: Cents;
  /** Months it takes at what is left for it, or null when nothing is. */
  laterMonths: number | null;
  /** What could still be put away by the same date, or null when nothing could. */
  smallerRemainingCents: Cents | null;
}

export interface RealityResult {
  leftBeforeGoalsCents: Cents;
  goalsCents: Cents;
  /** Left after goals and extra debt payments. Below zero, the plan does not fit. */
  leftCents: Cents;
  fits: boolean;
  /** One entry for each goal, each worked out with the other goals kept as they are. */
  options: RealityOption[];
  /** The most extra debt payment that fits with the goals kept. */
  extraThatFitsCents: Cents;
  /** Flexible categories that could go down, and to what. Together they cover the shortage or are all there is. */
  trims: { id: string; fromCents: Cents; toCents: Cents }[];
  /** True when the trims alone make the plan fit. */
  trimsCover: boolean;
}

/** The monthly amount for a goal, rounded up to the cent so it is not missed by a cent (as goalPace). */
const need = (g: RealityGoal) => (g.remainingCents <= 0n ? 0n : ceilTo(new Fraction(g.remainingCents, BigInt(Math.max(1, g.monthsLeft))), 1n));

/**
 * Defaults chosen here, the same as a checkup's balancing: a flexible category gives up at most
 * 20%, in $5 steps, largest first. A later date longer than 50 years counts as no option.
 */
export function realityCheck(r: RealityInput): RealityResult {
  const total = (xs: readonly Cents[]) => xs.reduce((a, b) => a + b, 0n);
  const before = r.incomeCents - r.billsCents - r.debtMinimumsCents - r.personalCents - (r.otherCents ?? 0n) - total(r.spending.map((s) => s.amountCents));
  const goals = total(r.goals.map(need));
  const left = before - goals - r.extraDebtCents;
  const short = left < 0n ? -left : 0n;

  const options = r.goals.map((g) => {
    const monthly = need(g);
    const room = monthly - short;
    const months = room > 0n && g.remainingCents > 0n ? Number(ceilTo(new Fraction(g.remainingCents, room), 1n)) : null;
    return {
      id: g.id,
      monthlyCents: monthly,
      laterMonths: months !== null && months <= 600 ? months : null,
      smallerRemainingCents: room > 0n ? room * BigInt(Math.max(1, g.monthsLeft)) : null,
    };
  });

  const trims: RealityResult["trims"] = [];
  let need2 = short;
  const flexible = r.spending
    .filter((s) => s.flexible)
    .sort((a, b) => (a.amountCents > b.amountCents ? -1 : a.amountCents < b.amountCents ? 1 : a.id < b.id ? -1 : 1));
  for (const s of flexible) {
    if (need2 <= 0n) break;
    const most = floorTo(Fraction.of(s.amountCents).mul(Fraction.pct(PERSONAL_DEFAULTS.balancingCapPct)), PERSONAL_DEFAULTS.categoryUnitCents);
    const want = ceilTo(need2, PERSONAL_DEFAULTS.categoryUnitCents);
    const cut = most < want ? most : want;
    if (cut <= 0n) continue;
    trims.push({ id: s.id, fromCents: s.amountCents, toCents: s.amountCents - cut });
    need2 -= cut;
  }

  const extraRoom = r.extraDebtCents - short;
  return {
    leftBeforeGoalsCents: before,
    goalsCents: goals,
    leftCents: left,
    fits: left >= 0n,
    options,
    extraThatFitsCents: extraRoom > 0n ? extraRoom : 0n,
    trims,
    trimsCover: short > 0n && need2 <= 0n,
  };
}
