import {
  DRIFT_LIMITS,
  driftOf,
  lastYearOf,
  monthsDoneIn,
  type BookAccount,
  type DriftLimits,
  type DriftLine,
} from './from-books';
import type { BudgetLiveSettings } from './rows';

// Where the year is heading against the plan, with no database. Lifted from the Werks
// router (routers/budget-books.ts driftFor), which read the books itself: here the caller
// asks driftRanges which date ranges of the books it needs, reads them through its own
// ledger adapter, and hands them to driftFromBooks. Same rules and limits as before.

/** A profit and loss over a date range, as the ledger adapter returns it. */
export interface BooksPeriod {
  accounts: readonly BookAccount[];
  /** Distinct months in the range with any income or cost posting. */
  monthsWithPostings: number;
}

export interface DateRange {
  from: string;
  to: string;
}

export interface DriftRanges {
  monthsDone: number;
  through: string;
  ytd: DateRange;
  priorSame: DateRange;
  priorFull: DateRange;
  /** Only when the live review forecasts from a look back window. */
  lookBack: DateRange | null;
}

/** The live budget's limits as the forecast reads them. */
export function driftLimitsOf(s: BudgetLiveSettings): DriftLimits {
  const l = s.limits;
  return {
    minMonths: l.minMonths,
    salesPct: l.salesPct,
    salesMinCents: BigInt(l.salesMinCents),
    overPct: l.overPct,
    underPct: l.underPct,
    lineMinCents: BigInt(l.lineMinCents),
    newLineMinCents: BigInt(l.newLineMinCents),
  };
}

const pad = (n: number) => String(n).padStart(2, '0');
const endOf = (year: number, month: number) =>
  `${year}-${pad(month)}-${pad(new Date(Date.UTC(year, month, 0)).getUTCDate())}`;

/** The first day of the month n months before the month after (year, month). */
function monthStartBack(year: number, month: number, n: number): string {
  return new Date(Date.UTC(year, month - n, 1)).toISOString().slice(0, 10);
}

const trailingOn = (live: BudgetLiveSettings | null) =>
  !!live && live.liveOn && live.forecastMethod === 'trailing';

/** The ranges of the books a drift needs, or null before the first full month of the year. */
export function driftRanges(
  budgetYear: number,
  today: string,
  live: BudgetLiveSettings | null,
): DriftRanges | null {
  const monthsDone = monthsDoneIn(budgetYear, today);
  if (monthsDone < 1) return null;
  const y = budgetYear;
  const through = endOf(y, monthsDone);
  return {
    monthsDone,
    through,
    ytd: { from: `${y}-01-01`, to: through },
    priorSame: { from: `${y - 1}-01-01`, to: endOf(y - 1, monthsDone) },
    priorFull: { from: `${y - 1}-01-01`, to: `${y - 1}-12-31` },
    lookBack: trailingOn(live)
      ? { from: monthStartBack(y, monthsDone, live!.trailingMonths), to: through }
      : null,
  };
}

/**
 * The drift view from books already read for driftRanges. With the live budget on, its owner
 * settings decide the forecast (a look back window carried through a look ahead window, or
 * last year's pattern) and the limits; with it off, last year's pattern and today's limits.
 */
export function driftFromBooks(input: {
  ranges: DriftRanges;
  live: BudgetLiveSettings | null;
  ytd: BooksPeriod;
  priorSame: BooksPeriod;
  priorFull: BooksPeriod;
  lookBack: BooksPeriod | null;
  planSalesCents: bigint;
  /** Active overhead lines with their mapped accounts; owner pay lines are left out here. */
  overheadLines: readonly (DriftLine & { ownerPay?: boolean })[];
}) {
  const { ranges, live } = input;
  const limits = live && live.liveOn ? driftLimitsOf(live) : DRIFT_LIMITS;
  const back = trailingOn(live) ? live!.trailingMonths : 0;
  const window = input.lookBack
    ? {
        lookBack: lastYearOf(input.lookBack.accounts),
        lookBackMonths: Math.max(1, Math.min(back, input.lookBack.monthsWithPostings)),
        pickedBack: back,
        ahead: live!.forwardMonths ?? 12,
        restOfYear: live!.forwardMonths === null,
      }
    : null;
  const view = driftOf({
    monthsDone: ranges.monthsDone,
    ytd: lastYearOf(input.ytd.accounts),
    priorSame: input.priorSame.accounts.length ? lastYearOf(input.priorSame.accounts) : null,
    priorFull: input.priorFull.monthsWithPostings >= 12 ? lastYearOf(input.priorFull.accounts) : null,
    planSalesCents: input.planSalesCents,
    overheadLines: input.overheadLines
      .filter((l) => !l.ownerPay)
      .map((l) => ({ id: l.id, name: l.name, plannedCents: l.plannedCents, accountIds: l.accountIds })),
    window,
    limits,
  });
  return { ...view, minMonths: limits.minMonths, through: ranges.through };
}
