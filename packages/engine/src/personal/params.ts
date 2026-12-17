import type { Cents } from "@livingbudget/money";

export type SavingsFloor = { kind: "amount"; cents: Cents } | { kind: "pct_of_income"; pct: number };

/** Household-settable parameters (spec §2.2.4). Percentages are whole or decimal numbers, e.g. 10 = 10%. */
export interface PersonalParams {
  minDataMonths: number; // 1–12
  trailingMonths: number; // 1–12
  forwardMonths: number; // 1–12
  overPct: number;
  underPct: number;
  categoryFloorCents: Cents;
  incomePct: number;
  incomeFloorCents: Cents;
  newCategoryFloorCents: Cents; // per month
  categoryUnitCents: Cents;
  incomeUnitCents: Cents;
  savingsFloor: SavingsFloor;
  reproposePct: number;
  /** Largest share of a flexible category the balancing set may cut. Not in the spec's table; spec gives "e.g., 20%". */
  balancingCapPct: number;
}

export const PERSONAL_DEFAULTS: Readonly<PersonalParams> = Object.freeze({
  minDataMonths: 2,
  trailingMonths: 3,
  forwardMonths: 3,
  overPct: 10,
  underPct: 15,
  categoryFloorCents: 2_500n,
  incomePct: 5,
  incomeFloorCents: 10_000n,
  newCategoryFloorCents: 2_000n,
  categoryUnitCents: 500n,
  incomeUnitCents: 5_000n,
  savingsFloor: { kind: "amount" as const, cents: 0n },
  reproposePct: 15,
  balancingCapPct: 20,
});

export interface ParamProblem {
  field: keyof PersonalParams;
  message: string;
}

const inRange = (v: number, lo: number, hi: number) => Number.isFinite(v) && v >= lo && v <= hi;

/** Range checks applied when settings are saved (spec §3.1 review_settings). */
export function validatePersonalParams(p: PersonalParams): ParamProblem[] {
  const out: ParamProblem[] = [];
  const int = (f: keyof PersonalParams, lo: number, hi: number) => {
    const v = p[f] as number;
    if (!Number.isInteger(v) || !inRange(v, lo, hi)) out.push({ field: f, message: `must be a whole number from ${lo} to ${hi}` });
  };
  const pct = (f: keyof PersonalParams) => {
    if (!inRange(p[f] as number, 1, 100)) out.push({ field: f, message: "must be from 1% to 100%" });
  };
  int("minDataMonths", 1, 12);
  int("trailingMonths", 1, 12);
  int("forwardMonths", 1, 12);
  pct("overPct");
  pct("underPct");
  pct("incomePct");
  pct("reproposePct");
  pct("balancingCapPct");
  if (p.categoryFloorCents < 0n || p.categoryFloorCents > 100_000n) out.push({ field: "categoryFloorCents", message: "must be from $0 to $1,000" });
  for (const f of ["categoryUnitCents", "incomeUnitCents"] as const) {
    if (p[f] < 1n || p[f] > 10_000n) out.push({ field: f, message: "must be from 1 cent to $100" });
  }
  if (p.incomeFloorCents < 0n) out.push({ field: "incomeFloorCents", message: "must not be negative" });
  if (p.newCategoryFloorCents < 0n) out.push({ field: "newCategoryFloorCents", message: "must not be negative" });
  if (p.savingsFloor.kind === "amount" && p.savingsFloor.cents < 0n) out.push({ field: "savingsFloor", message: "must not be negative" });
  if (p.savingsFloor.kind === "pct_of_income" && !inRange(p.savingsFloor.pct, 0, 100)) out.push({ field: "savingsFloor", message: "must be from 0% to 100%" });
  return out;
}
