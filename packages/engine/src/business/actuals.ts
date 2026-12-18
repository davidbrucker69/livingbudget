import { divHalfUp } from './formulas';

// Budget vs actual (spec section 7): the plan for a period next to what happened, row by
// row. Pure. A row whose source is not live yet says so and has no actual, never a silent
// zero dollars. The plan for a period is the year's plan spread evenly by month.

export type ActualSource = 'invoices' | 'clock' | 'books';

export interface PeriodRowInput {
  key: string;
  label: string;
  unit: 'money' | 'hours';
  /** The year's plan: cents, or tenths of an hour. Null when the plan has none. */
  annual: bigint | null;
  /** The actual for the period, or null with the reason it is missing. */
  actual: bigint | null;
  waiting: string | null;
  source: ActualSource;
  /** True for income rows (more actual is good), false for cost and hour rows. */
  income?: boolean;
  note?: string | null;
  /** The plan of the period already worked out (dated versions); overrides annual. */
  planned?: bigint | null;
}

export interface PeriodRow {
  key: string;
  label: string;
  unit: 'money' | 'hours';
  source: ActualSource;
  budget: string | null;
  actual: string | null;
  remaining: string | null;
  variance: string | null;
  /** Variance as a percent of the budget with one place, or null. */
  variancePercent: string | null;
  waiting: string | null;
  note: string | null;
  income: boolean;
}

/** The plan of k months of a year: annual x k / 12, half up once. */
export function planForMonths(annual: bigint, months: number): bigint {
  return divHalfUp(annual * BigInt(months), 12n);
}

function percentOneDecimal(part: bigint, whole: bigint): string | null {
  if (whole === 0n) return null;
  const tenths = divHalfUp(part * 1000n, whole < 0n ? -whole : whole);
  const neg = tenths < 0n;
  const abs = neg ? -tenths : tenths;
  return `${neg ? '-' : ''}${abs / 10n}.${abs % 10n}`;
}

export function periodRow(r: PeriodRowInput, months: number): PeriodRow {
  const budget =
    r.planned !== undefined
      ? r.planned
      : r.annual === null
        ? null
        : planForMonths(r.annual, months);
  const actual = r.actual;
  const both = budget !== null && actual !== null;
  return {
    key: r.key,
    label: r.label,
    unit: r.unit,
    source: r.source,
    budget: budget === null ? null : budget.toString(),
    actual: actual === null ? null : actual.toString(),
    remaining: both ? (budget - actual).toString() : null,
    variance: both ? (actual - budget).toString() : null,
    variancePercent: both ? percentOneDecimal(actual - budget, budget) : null,
    waiting: actual === null ? r.waiting : null,
    note: r.note ?? null,
    income: r.income === true,
  };
}

/** Seconds to tenths of an hour, half up. */
export function tenthsOfSeconds(seconds: bigint): bigint {
  return divHalfUp(seconds, 360n);
}

export interface Period {
  from: string;
  to: string;
  /** Months of the plan the period carries. */
  months: number;
  label: string;
}

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function lastDay(year: number, month: number): string {
  // Day 0 of the next month is the last day of this one (calendar math, no time zone).
  const d = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/**
 * The period asked for, against today in the company's time zone: a month of the budget
 * year, or the year to date (through today in the current year, the whole year for a past
 * one, nothing yet for a future one).
 */
export function periodOf(year: number, month: number | null, today: string): Period | null {
  const thisYear = Number(today.slice(0, 4));
  if (month !== null) {
    const from = `${year}-${String(month).padStart(2, '0')}-01`;
    if (from > today) return null;
    const end = lastDay(year, month);
    return {
      from,
      to: end < today ? end : today,
      months: 1,
      label: `${MONTHS[month - 1]} ${year}`,
    };
  }
  if (year > thisYear) return null;
  if (year < thisYear)
    return { from: `${year}-01-01`, to: `${year}-12-31`, months: 12, label: `${year}` };
  const m = Number(today.slice(5, 7));
  return { from: `${year}-01-01`, to: today, months: m, label: `${year} to date` };
}
