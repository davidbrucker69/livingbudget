import { ceilTo, Fraction, type Cents } from "@livingbudget/money";
import { addMonths, monthOf } from "./months.js";
import type { Month } from "./types.js";

// When a business's money really moves: sales are made on one day and paid for later, and job
// costs follow the work. Pure: callers pass every figure and date. The forecast adds the result
// up day by day next to payroll, overhead and loan payments.

const DAY = 86_400_000;
const at = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const daysIn = (m: Month) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0)).getUTCDate();
/** One day's part of an amount spread over `of` days. The running total is rounded down, so the days add up exactly. */
const part = (total: Cents, d: number, of: number): Cents => (total * BigInt(d)) / BigInt(of) - (total * BigInt(d - 1)) / BigInt(of);

/**
 * A year's amount for one calendar month (1 to 12). The weights are twelve amounts from any
 * normal year, used only for their proportions; null means the same every month. The twelve
 * months always add up to the year exactly.
 */
export function monthShare(yearCents: Cents, weights: readonly Cents[] | null, month: number): Cents {
  const w = weights && weights.reduce((a, b) => a + b, 0n) > 0n ? weights : Array.from({ length: 12 }, () => 1n);
  const all = w.reduce((a, b) => a + b, 0n);
  const upTo = (n: number) => w.slice(0, n).reduce((a, b) => a + b, 0n);
  return (yearCents * upTo(month)) / all - (yearCents * upTo(month - 1)) / all;
}

export interface TimedFlow {
  yearCents: Cents;
  weights: readonly Cents[] | null;
  /** Days between the work and the money. */
  days: number;
  /** Already owed on `owedOn`, from work before then. */
  owedCents: Cents;
  owedOn: string;
}

/**
 * The money of a flow on each day from `today` to `end`.
 *
 * Defaults chosen here:
 * - A month's work is spread evenly over its days, and each day's money moves `days` later.
 * - What is already owed arrives evenly over the next `days` days (30 when that is zero), so a
 *   new business with nothing owed to it sees no money before its first customers pay.
 * - Money that was due before today has already moved, and is in the cash the person entered.
 */
export function timedFlow(f: TimedFlow, today: string, end: string): Map<string, Cents> {
  const out = new Map<string, Cents>();
  const add = (day: string, cents: Cents) => {
    if (cents !== 0n && day >= today && day <= end) out.set(day, (out.get(day) ?? 0n) + cents);
  };
  const over = f.days > 0 ? f.days : 30;
  for (let d = 1; d <= over; d++) add(at(f.owedOn, d), part(f.owedCents, d, over));
  for (let m = monthOf(f.owedOn); m <= monthOf(end); m = addMonths(m, 1)) {
    const total = monthShare(f.yearCents, f.weights, Number(m.slice(5, 7)));
    const days = daysIn(m);
    for (let d = 1; d <= days; d++) {
      const day = `${m}-${String(d).padStart(2, "0")}`;
      if (day >= f.owedOn) add(at(day, f.days), part(total, d, days));
    }
  }
  return out;
}

/** A price change in tenths of a percent, rounded up so it is enough. */
const tenths = (rise: Fraction): bigint => ceilTo(rise.mul(Fraction.of(1000n)), 1n);

/** The price rise that brings in `shortCents` more on the same work, in tenths of a percent, or null without sales. */
export function priceRiseToCover(salesCents: Cents, shortCents: Cents): bigint | null {
  if (salesCents <= 0n) return null;
  return shortCents <= 0n ? 0n : tenths(new Fraction(shortCents, salesCents));
}

/**
 * The price rise that leaves a target share of sales as profit when the costs stay the same, in
 * tenths of a percent. Zero when the target is already met; null without sales or for a target
 * of 100% or more. The target is in hundredths of a percent.
 */
export function priceRiseForMargin(salesCents: Cents, costsCents: Cents, targetBps: bigint): bigint | null {
  if (salesCents <= 0n || targetBps >= 10_000n) return null;
  // Sales that reach it = costs / (1 - target).
  const more = new Fraction(costsCents * 10_000n, 10_000n - targetBps).sub(Fraction.of(salesCents));
  return more.num <= 0n ? 0n : tenths(more.div(Fraction.of(salesCents)));
}

/** An amount of sales after a price rise in tenths of a percent, rounded up to the cent. */
export const atHigherPrice = (cents: Cents, riseTenths: bigint): Cents => ceilTo(new Fraction(cents * (1000n + riseTenths), 1000n), 1n);
