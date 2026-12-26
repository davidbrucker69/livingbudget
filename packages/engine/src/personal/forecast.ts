import type { Cents } from "@livingbudget/money";
import type { Month } from "../types.js";
import { addMonths, monthOf } from "../months.js";
import type { PayoffResult } from "./debt.js";
import { dueDates, type Frequency } from "./recurring.js";

// The forecast, for a household or a business: cash day by day from today, shown a month at a time, with the debts
// and savings alongside. Pure: callers pass today and every figure, all from the person's plan.

/** A payday or a bill with real dates. */
export interface DatedAmount {
  name: string;
  amountCents: Cents;
  /** What the plan holds for it each month (its monthly equivalent). */
  monthlyCents: Cents;
  frequency: Frequency;
  startsOn: string;
  endsOn?: string | null;
}

export interface ForecastLine {
  name: string;
  /** The plan for each forecast month, this month first. */
  plannedCents: readonly Cents[];
  /** Paydays or bills inside the line. The rest of the plan is spread evenly over the days. */
  dated: readonly DatedAmount[];
  /** Adds the line up under this name in each month's `groups`. Spending lines only. */
  group?: string;
}

/** Money already worked out for each day, such as customers paying for past work. */
export interface ForecastFlow {
  name: string;
  /** Goes out rather than comes in, under this group. */
  group?: string;
  out?: boolean;
  on: ReadonlyMap<string, Cents>;
}

export interface ForecastSaving {
  name: string;
  plannedCents: readonly Cents[];
  /** What the goal still needs; savings stop there. Null for savings with no target. */
  remainingCents: Cents | null;
}

export interface ForecastDebt {
  id: string;
  name: string;
  balanceCents: Cents;
  minimumCents: Cents;
  /** A due date; the payment falls on that day each month. Null: the last day. */
  dueOn: string | null;
}

/** A dated change ahead, such as a move or a new job. Money in is positive, money out negative. */
export interface ForecastChange {
  name: string;
  amountCents: Cents;
  startsOn: string;
  endsOn: string | null;
  /** True: it happens one time, on the start date. False: every month, spread over the days. */
  once: boolean;
}

export interface ForecastInput {
  today: string;
  /** Full months after this one. */
  months: number;
  startCashCents: Cents;
  income: readonly ForecastLine[];
  spending: readonly ForecastLine[];
  savings: readonly ForecastSaving[];
  debts: readonly ForecastDebt[];
  /** The payoff from next month on. */
  payoff: PayoffResult | null;
  changes: readonly ForecastChange[];
  flows?: readonly ForecastFlow[];
}

export interface ForecastMonth {
  month: Month;
  /** True for this month, which counts only the days from today on. */
  partial: boolean;
  incomeCents: Cents;
  /** Dated bills. */
  billsCents: Cents;
  /** Everything else that is spent. */
  spendingCents: Cents;
  debtCents: Cents;
  savingsCents: Cents;
  /** Net of the dated changes ahead. */
  changesCents: Cents;
  endCashCents: Cents;
  lowCents: Cents;
  lowOn: string;
  /** The first day cash is below zero, and what took it there (null for everyday spending). */
  short: { on: string; because: string | null } | null;
  debtLeftCents: Cents;
  /** Put into savings since the forecast began. */
  savedCents: Cents;
  /** What went out for each named group, when the lines are grouped. */
  groups: Record<string, Cents>;
}

const CYCLE_DAYS: Record<Frequency, number> = { weekly: 7, biweekly: 14, semimonthly: 16, monthly: 31, quarterly: 92, yearly: 366 };
const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const daysIn = (m: Month) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0)).getUTCDate();
const dayOf = (m: Month, d: number) => `${m}-${String(d).padStart(2, "0")}`;
const sum = (xs: readonly Cents[]) => xs.reduce((a, b) => a + b, 0n);

/**
 * Defaults chosen here:
 * - This month counts from today, inclusive. Even amounts count only its remaining days.
 * - On a day with both, pay comes in before bills go out.
 * - Savings and extra debt payments go out on the last day of the month, from next month on.
 * - A line whose next payday or due date is less than one cycle after a month is not spread
 *   over that month: its money simply falls on the date.
 * - This month's debt payments are the minimums still due; the payoff starts next month.
 */
export function runForecast(input: ForecastInput): ForecastMonth[] {
  const first = monthOf(input.today);
  const out: ForecastMonth[] = [];
  let cash = input.startCashCents;
  let saved = 0n;
  let owed = sum(input.debts.map((d) => d.balanceCents));
  const goalLeft = input.savings.map((s) => s.remainingCents);

  for (let i = 0; i <= input.months; i++) {
    const month = addMonths(first, i);
    const days = daysIn(month);
    const from = i === 0 ? Number(input.today.slice(8, 10)) : 1;
    const start = dayOf(month, 1);
    const open = dayOf(month, from);
    const end = dayOf(month, days);
    const row: ForecastMonth = {
      month,
      partial: from > 1,
      incomeCents: 0n,
      billsCents: 0n,
      spendingCents: 0n,
      debtCents: 0n,
      savingsCents: 0n,
      changesCents: 0n,
      endCashCents: 0n,
      lowCents: cash,
      lowOn: open,
      short: null,
      debtLeftCents: 0n,
      savedCents: 0n,
      groups: {},
    };
    const tally = (group: string | undefined, cents: Cents) => {
      if (group) row.groups[group] = (row.groups[group] ?? 0n) + cents;
    };

    // What falls on real dates, and what is spread over the days.
    const inOn = new Map<string, Cents>();
    const outOn = new Map<string, { name: string; cents: Cents }[]>();
    const pushOut = (day: string, name: string, cents: Cents) => {
      if (cents > 0n) outOn.set(day, [...(outOn.get(day) ?? []), { name, cents }]);
    };
    const active = (d: DatedAmount) => d.startsOn <= addDays(end, CYCLE_DAYS[d.frequency]) && (!d.endsOn || d.endsOn >= start);
    const rest = (l: ForecastLine) => {
      const r = (l.plannedCents[i] ?? 0n) - sum(l.dated.filter(active).map((d) => d.monthlyCents));
      return r > 0n ? r : 0n;
    };
    for (const l of input.income)
      for (const d of l.dated)
        for (const day of dueDates(d, open, end)) {
          inOn.set(day, (inOn.get(day) ?? 0n) + d.amountCents);
          row.incomeCents += d.amountCents;
        }
    for (const l of input.spending)
      for (const d of l.dated)
        for (const day of dueDates(d, open, end)) {
          pushOut(day, d.name, d.amountCents);
          row.billsCents += d.amountCents;
          tally(l.group, d.amountCents);
        }

    const paid = i === 0 ? null : input.payoff?.schedule[i - 1];
    for (const d of input.debts) {
      const due = d.dueOn ? dayOf(month, Math.min(Number(d.dueOn.slice(8, 10)), days)) : end;
      if (i === 0) {
        if (due < open) continue;
        const pay = d.minimumCents < d.balanceCents ? d.minimumCents : d.balanceCents;
        pushOut(due, d.name, pay);
        row.debtCents += pay;
        continue;
      }
      const pay = paid?.payments[d.id] ?? 0n;
      const min = pay < d.minimumCents ? pay : d.minimumCents;
      pushOut(due, d.name, min);
      pushOut(end, `Extra to ${d.name}`, pay - min);
      row.debtCents += pay;
    }
    if (i > 0) owed = paid ? paid.leftCents : 0n;

    if (i > 0) {
      input.savings.forEach((s, k) => {
        const left = goalLeft[k]!;
        const want = s.plannedCents[i] ?? 0n;
        const put = left !== null && left < want ? left : want;
        if (left !== null) goalLeft[k] = left - put;
        pushOut(end, s.name, put);
        row.savingsCents += put;
      });
    }

    const evenIn = sum(input.income.map(rest));
    // Each group is spread on its own, so its days add up to its own total.
    const evenOut = [...new Set(input.spending.map((l) => l.group))].map((group) => ({ group, cents: sum(input.spending.filter((l) => l.group === group).map(rest)) }));
    let changeIn = 0n;
    let changeOut = 0n;
    for (const ch of input.changes) {
      const size = ch.amountCents < 0n ? -ch.amountCents : ch.amountCents;
      if (ch.once) {
        if (ch.startsOn < open || ch.startsOn > end) continue;
        if (ch.amountCents > 0n) inOn.set(ch.startsOn, (inOn.get(ch.startsOn) ?? 0n) + size);
        else pushOut(ch.startsOn, ch.name, size);
        row.changesCents += ch.amountCents;
      } else if (monthOf(ch.startsOn) <= month && (!ch.endsOn || monthOf(ch.endsOn) >= month)) {
        // A monthly change counts for the whole of its first and last months.
        if (ch.amountCents > 0n) changeIn += size;
        else changeOut += size;
      }
    }

    // Even amounts: the running share to a day is rounded down, so the days add up exactly.
    const share = (total: Cents, d: number) => (total * BigInt(d)) / BigInt(days) - (total * BigInt(d - 1)) / BigInt(days);
    for (let d = from; d <= days; d++) {
      const day = dayOf(month, d);
      const inEven = share(evenIn, d);
      let outEven = 0n;
      for (const e of evenOut) {
        const v = share(e.cents, d);
        outEven += v;
        tally(e.group, v);
      }
      let flowIn = 0n;
      for (const f of input.flows ?? []) {
        const v = f.on.get(day) ?? 0n;
        if (f.out) {
          outEven += v;
          tally(f.group, v);
        } else flowIn += v;
      }
      const chIn = share(changeIn, d);
      const chOut = share(changeOut, d);
      row.incomeCents += inEven + flowIn;
      row.spendingCents += outEven;
      row.changesCents += chIn - chOut;
      cash += (inOn.get(day) ?? 0n) + inEven + flowIn + chIn;
      const note = (because: string | null) => {
        if (cash < row.lowCents) {
          row.lowCents = cash;
          row.lowOn = day;
        }
        if (cash < 0n && !row.short) row.short = { on: day, because };
      };
      if (d === from) row.lowCents = cash;
      cash -= outEven + chOut;
      note(null);
      for (const o of outOn.get(day) ?? []) {
        cash -= o.cents;
        note(o.name);
      }
    }
    saved += row.savingsCents;
    row.endCashCents = cash;
    row.debtLeftCents = owed;
    row.savedCents = saved;
    out.push(row);
  }
  return out;
}
