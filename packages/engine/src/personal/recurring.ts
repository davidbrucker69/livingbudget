import type { Cents } from "@livingbudget/money";

// Recurring bills: when a bill falls due, and which repeating charges in the history look like
// bills. Pure and deterministic: same input, same output, no clock (callers pass "today").
// The spec leaves a "new recurring charge detected" rule undescribed and says any such rule
// must stay deterministic; this one only suggests, and a person decides.

export type Frequency = "weekly" | "biweekly" | "semimonthly" | "monthly" | "quarterly" | "yearly";
export const FREQUENCIES: readonly Frequency[] = ["weekly", "biweekly", "semimonthly", "monthly", "quarterly", "yearly"];

const DAY = 86_400_000;
const toTime = (iso: string) => Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));
const toIso = (t: number) => new Date(t).toISOString().slice(0, 10);
export const addDays = (iso: string, n: number) => toIso(toTime(iso) + n * DAY);
export const daysBetween = (a: string, b: string) => Math.round((toTime(b) - toTime(a)) / DAY);

function daysInMonth(y: number, m0: number): number {
  return new Date(Date.UTC(y, m0 + 1, 0)).getUTCDate();
}

/** The same day of the month n months later, held to the month's last day (Jan 31 + 1 = Feb 28). */
function addMonthsClamped(iso: string, n: number, day = Number(iso.slice(8, 10))): string {
  const y = Number(iso.slice(0, 4));
  const m0 = Number(iso.slice(5, 7)) - 1 + n;
  const ny = y + Math.floor(m0 / 12);
  const nm = ((m0 % 12) + 12) % 12;
  const d = Math.min(day, daysInMonth(ny, nm));
  return `${String(ny).padStart(4, "0")}-${String(nm + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/**
 * The k-th due date (k = 0 is the first) of a schedule that starts on `start`. Semimonthly
 * (default chosen here) is the start's day and 15 days later each month, each held to the
 * month's last day.
 */
export function nthDue(start: string, frequency: Frequency, k: number): string {
  switch (frequency) {
    case "weekly":
      return addDays(start, 7 * k);
    case "biweekly":
      return addDays(start, 14 * k);
    case "monthly":
      return addMonthsClamped(start, k);
    case "quarterly":
      return addMonthsClamped(start, 3 * k);
    case "yearly":
      return addMonthsClamped(start, 12 * k);
    case "semimonthly": {
      const day = Number(start.slice(8, 10));
      const base = addMonthsClamped(start, Math.floor(k / 2), day);
      return k % 2 === 0 ? base : addMonthsClamped(start, Math.floor(k / 2), Math.min(day + 15, 31));
    }
  }
}

/** Every due date from `from` to `to` (inclusive), within the schedule's start and end. At most 400. */
export function dueDates(s: { startsOn: string; endsOn?: string | null; frequency: Frequency }, from: string, to: string): string[] {
  const out: string[] = [];
  // Jump close to `from` so long schedules stay cheap.
  const perYear = { weekly: 52, biweekly: 26, semimonthly: 24, monthly: 12, quarterly: 4, yearly: 1 }[s.frequency];
  const gap = daysBetween(s.startsOn, from);
  let k = gap > 0 ? Math.max(0, Math.floor((gap / 366) * perYear) - 2) : 0;
  for (let guard = 0; guard < 2000 && out.length < 400; guard++, k++) {
    const d = nthDue(s.startsOn, s.frequency, k);
    if (d > to || (s.endsOn && d > s.endsOn)) break;
    if (d >= from) out.push(d);
  }
  return out;
}

export interface HistoryCharge {
  /** Normalized payee, the grouping key. */
  payee: string;
  /** Shown name: the payee as it reads on the statement. */
  label: string;
  postedDate: string;
  /** Money out is positive here. */
  amountCents: Cents;
  categoryId: string | null;
}

export interface RecurringSuggestion {
  payee: string;
  label: string;
  frequency: Frequency;
  /** The typical amount: the median of the matching charges. */
  amountCents: Cents;
  lastDate: string;
  nextDue: string;
  occurrences: number;
  categoryId: string | null;
}

const PATTERNS: { frequency: Frequency; days: number; slack: number }[] = [
  { frequency: "weekly", days: 7, slack: 1 },
  { frequency: "biweekly", days: 14, slack: 2 },
  { frequency: "monthly", days: 30.4, slack: 4 },
  { frequency: "quarterly", days: 91.3, slack: 7 },
  { frequency: "yearly", days: 365.25, slack: 10 },
];

function median(xs: bigint[]): bigint {
  const s = [...xs].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  return s[Math.floor((s.length - 1) / 2)]!;
}

/**
 * Repeating charges that look like bills. Defaults chosen here: at least 3 charges from the
 * same payee (2 for yearly), every gap within the pattern's slack, every amount within 10%
 * of the median, and the last charge recent enough that the next one is not long overdue.
 * Payees in `skip` (already bills, or dismissed) are left out. Sorted by next due date.
 */
export function detectRecurring(charges: readonly HistoryCharge[], today: string, skip: ReadonlySet<string> = new Set()): RecurringSuggestion[] {
  const byPayee = new Map<string, HistoryCharge[]>();
  for (const c of charges) {
    if (!c.payee || c.amountCents <= 0n || skip.has(c.payee)) continue;
    const list = byPayee.get(c.payee) ?? [];
    list.push(c);
    byPayee.set(c.payee, list);
  }
  const out: RecurringSuggestion[] = [];
  for (const [payee, list] of byPayee) {
    // One charge per day at most: a split purchase on one day is one charge.
    const byDay = new Map<string, HistoryCharge>();
    for (const c of list.sort((a, b) => (a.postedDate < b.postedDate ? -1 : a.postedDate > b.postedDate ? 1 : 0))) if (!byDay.has(c.postedDate)) byDay.set(c.postedDate, c);
    const seq = [...byDay.values()];
    if (seq.length < 2) continue;
    const gaps = seq.slice(1).map((c, i) => daysBetween(seq[i]!.postedDate, c.postedDate));
    const avg = gaps.reduce((a, b) => a + b, 0) / gaps.length;
    const pattern = PATTERNS.find((p) => Math.abs(avg - p.days) <= p.slack && gaps.every((g) => Math.abs(g - p.days) <= p.slack * 1.5));
    if (!pattern) continue;
    if (seq.length < (pattern.frequency === "yearly" ? 2 : 3)) continue;
    const amounts = seq.map((c) => c.amountCents);
    const mid = median(amounts);
    if (!amounts.every((a) => (a > mid ? a - mid : mid - a) * 10n <= mid)) continue;
    const last = seq[seq.length - 1]!;
    const nextDue = nthDue(last.postedDate, pattern.frequency, 1);
    // Stopped: the next charge is more than a full cycle late.
    if (daysBetween(nextDue, today) > pattern.days) continue;
    const cats = new Map<string, number>();
    for (const c of seq) if (c.categoryId) cats.set(c.categoryId, (cats.get(c.categoryId) ?? 0) + 1);
    const categoryId = [...cats.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0]?.[0] ?? null;
    out.push({ payee, label: last.label, frequency: pattern.frequency, amountCents: mid, lastDate: last.postedDate, nextDue, occurrences: seq.length, categoryId });
  }
  return out.sort((a, b) => (a.nextDue < b.nextDue ? -1 : a.nextDue > b.nextDue ? 1 : a.payee < b.payee ? -1 : 1));
}

/**
 * Whether a due date looks paid: a charge in the bill's category (or from its payee) within
 * 5 days before to 3 days after the date, within 10% of the bill's amount. Default chosen here.
 */
export function looksPaid(
  bill: { categoryId: string; payee?: string | null; amountCents: Cents },
  due: string,
  charges: readonly HistoryCharge[],
): boolean {
  return charges.some((c) => {
    const d = daysBetween(due, c.postedDate);
    if (d < -5 || d > 3) return false;
    if (!(c.categoryId === bill.categoryId || (bill.payee && c.payee === bill.payee))) return false;
    const diff = c.amountCents > bill.amountCents ? c.amountCents - bill.amountCents : bill.amountCents - c.amountCents;
    return diff * 10n <= bill.amountCents;
  });
}
