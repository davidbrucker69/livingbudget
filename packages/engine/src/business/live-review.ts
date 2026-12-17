import type { BudgetLiveSettings } from './rows';
import type { Suggestion } from './from-books';
import { formatMoney } from './money-format';

// LIVE BUDGET REVIEWS (David, 12/15/2026: "we need a turn on live budget where ai will
// evaluate the budgets on a selected frequency and provide proposed adjusted to accept or
// decline for future estimates"; 0276). When the company turns the live budget on, each
// Active budget of this year is reviewed on its schedule: weekly on a weekday, or monthly or
// quarterly on a day of the month. A review reads the living budget's checkup (this year's
// books against the plan, routers/budget-books.ts driftFor): every adjustment and every
// amount is worked out there by code from the books. The company's own AI then evaluates
// them: it writes a short summary, a reason for each, and may hold one back with a reason
// (a one time cost, a timing blip). It never sets or changes a figure. Each proposal waits
// for a person to accept or decline it; an accepted one changes the plan as a new dated
// version and the labor sell rates follow, so new estimates take it. A sent or accepted
// estimate keeps the budget copy it was priced with (budget/snapshot.ts), so past estimates
// never change. A declined adjustment is not proposed again until its amount moves by more
// than the percent the company set (10 to start). With no AI set up the review still runs
// on the plain checks. The forecast window and the limits are the company's (0278).

export const LIVE_FREQUENCIES = ['weekly', 'monthly', 'quarterly'] as const;

const pad = (n: number) => String(n).padStart(2, '0');

/** Monday 1 to Sunday 7 of a date. */
export function weekdayOf(date: string): number {
  const d = new Date(`${date}T12:00:00Z`).getUTCDay();
  return d === 0 ? 7 : d;
}

/** The ISO week of a date, for example 2027-W03. */
export function isoWeekOf(date: string): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 4 - weekdayOf(date));
  const year = d.getUTCFullYear();
  const first = Date.UTC(year, 0, 1);
  const thursday = Date.UTC(year, d.getUTCMonth(), d.getUTCDate());
  const week = Math.floor((thursday - first) / 86400000 / 7) + 1;
  return `${year}-W${pad(week)}`;
}

/**
 * The period a scheduled review is due for on a day, or null when it is not due yet. A
 * server that was down catches up later in the same period; the claim keeps it to one.
 */
export function duePeriod(
  s: Pick<BudgetLiveSettings, 'liveOn' | 'frequency' | 'runDay'>,
  today: string,
): string | null {
  if (!s.liveOn) return null;
  const year = today.slice(0, 4);
  const month = Number(today.slice(5, 7));
  const dayOfMonth = Number(today.slice(8, 10));
  if (s.frequency === 'weekly') return weekdayOf(today) >= s.runDay ? isoWeekOf(today) : null;
  if (s.frequency === 'monthly') return dayOfMonth >= s.runDay ? today.slice(0, 7) : null;
  const firstMonth = month % 3 === 1;
  if (firstMonth && dayOfMonth < s.runDay) return null;
  return `${year}-Q${Math.ceil(month / 3)}`;
}

/** The next day a scheduled review runs, on or after today. Pure. */
export function nextRunOn(
  s: Pick<BudgetLiveSettings, 'liveOn' | 'frequency' | 'runDay'>,
  today: string,
  ranThisPeriod: boolean,
): string | null {
  if (!s.liveOn) return null;
  const d = new Date(`${today}T12:00:00Z`);
  const iso = (x: Date) => x.toISOString().slice(0, 10);
  if (s.frequency === 'weekly') {
    let add = (s.runDay - weekdayOf(today) + 7) % 7;
    if (add === 0 && ranThisPeriod) add = 7;
    if (add !== 0 && !ranThisPeriod && weekdayOf(today) > s.runDay) add = 0;
    d.setUTCDate(d.getUTCDate() + add);
    return iso(d);
  }
  const step = s.frequency === 'monthly' ? 1 : 3;
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth();
  const startOfPeriod = s.frequency === 'monthly' ? m : m - (m % 3);
  if (!ranThisPeriod) {
    const due = new Date(Date.UTC(y, startOfPeriod, s.runDay, 12));
    return iso(due > d ? due : d);
  }
  return iso(new Date(Date.UTC(y, startOfPeriod + step, s.runDay, 12)));
}

/**
 * When the card's next review runs and the first one that can propose a change. Pure.
 * Reviews run only for a budget Active for the year of the day, so with none Active this
 * year the next review is the first run of the soonest year that has one. A review reads
 * the books through the last full month and proposes nothing until minMonths are in, so
 * proposalsFrom is the first run after that, shown only when it comes after nextRunOn.
 */
export function liveSchedule(
  s: Pick<BudgetLiveSettings, 'liveOn' | 'frequency' | 'runDay'>,
  today: string,
  ranThisPeriod: boolean,
  activeYears: readonly number[],
  minMonths: number,
): { nextRunOn: string | null; startsYear: number | null; proposalsFrom: string | null } {
  const none = { nextRunOn: null, startsYear: null, proposalsFrom: null };
  if (!s.liveOn) return none;
  const year = Number(today.slice(0, 4));
  const thisYear = activeYears.includes(year);
  const ahead = activeYears.filter((y) => y > year).sort((a, b) => a - b)[0];
  const budgetYear = thisYear ? year : ahead;
  if (budgetYear === undefined) return none;
  const next = thisYear
    ? nextRunOn(s, today, ranThisPeriod)
    : nextRunOn(s, `${budgetYear}-01-01`, false);
  if (!next) return none;
  let run: string | null = nextRunOn(s, `${budgetYear}-01-01`, false);
  for (let i = 0; run && i < 60; i += 1) {
    if (Number(run.slice(0, 4)) > budgetYear) {
      run = null;
      break;
    }
    if (Number(run.slice(5, 7)) - 1 >= minMonths) break;
    run = nextRunOn(s, run, true);
  }
  return {
    nextRunOn: next,
    startsYear: thisYear ? null : budgetYear,
    proposalsFrom: run && run > next ? run : null,
  };
}

/**
 * The adjustments worth proposing: a key declined before comes back only when its amount
 * moved by more than movePct percent of the declined amount.
 */
export function notDeclined(
  suggestions: readonly Suggestion[],
  declined: ReadonlyMap<string, bigint>,
  /** A declined one comes back only when its amount moved more than this percent. */
  movePct = 10,
): Suggestion[] {
  return suggestions.filter((x) => {
    const was = declined.get(x.key);
    if (was === undefined) return true;
    const d = x.toCents - was;
    const moved = d < 0n ? -d : d;
    return moved * 100n > (was > 0n ? was : 1n) * BigInt(movePct);
  });
}

export const LIVE_SYSTEM = [
  "You review a small business's yearly budget against its books for the owner.",
  'A program already worked out every figure and every proposed adjustment. Use only those findings and their numbers.',
  'Never invent an amount, a date, an account or a cause. Do no arithmetic of your own and never suggest a different amount.',
  'Answer with one JSON object and nothing else: {"summary": string, "items": [{"key": string, "why": string, "hold": boolean}]}.',
  'summary: two or three short plain sentences on how the year is tracking against the plan and what matters most.',
  'items: one per adjustment key given. why: one or two plain sentences on why to take it or what to check first.',
  'hold: true only when the findings suggest the change may not last (for example one large month or a cost that looks one time); say why in why.',
  'No lists, headings or accounting jargon in the text.',
].join(' ');

const MONEY_TOKEN = /\$\s?\d+(?:,\d{3})*(?:\.\d{1,2})?/g;
/** A dollar amount in whole dollars, as written in the findings (cents dropped). */
const normMoney = (m: string) => m.replace(/\s/g, '').replace(/\.\d{1,2}$/, '');

/** Text the AI wrote, kept only when every dollar amount in it was among the findings. */
export function keepWords(text: unknown, allowed: ReadonlySet<string>, max: number): string | null {
  if (typeof text !== 'string') return null;
  const t = text
    .replace(/[\u2012-\u2015]/g, ',')
    .replace(/\s+/g, ' ')
    .trim();
  if (!t) return null;
  for (const m of t.match(MONEY_TOKEN) ?? []) {
    if (!allowed.has(normMoney(m))) return null;
  }
  return t.slice(0, max);
}

export interface AiReview {
  summary: string | null;
  items: Map<string, { why: string | null; hold: boolean }>;
}

/** Reads the AI's JSON reply. Unknown keys and invented amounts are dropped. Pure. */
export function readAiReview(
  text: string,
  keys: ReadonlySet<string>,
  allowed: ReadonlySet<string>,
): AiReview | null {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as { summary?: unknown; items?: unknown };
  const items = new Map<string, { why: string | null; hold: boolean }>();
  for (const it of Array.isArray(r.items) ? r.items : []) {
    if (!it || typeof it !== 'object') continue;
    const o = it as { key?: unknown; why?: unknown; hold?: unknown };
    if (typeof o.key !== 'string' || !keys.has(o.key) || items.has(o.key)) continue;
    items.set(o.key, { why: keepWords(o.why, allowed, 600), hold: o.hold === true });
  }
  return { summary: keepWords(r.summary, allowed, 1500), items };
}

/** Whole dollar forms of every amount the AI is shown, so its words may repeat them. */
export function allowedAmounts(texts: readonly string[], amounts: readonly bigint[]): Set<string> {
  const out = new Set<string>();
  for (const t of texts) for (const m of t.match(MONEY_TOKEN) ?? []) out.add(normMoney(m));
  for (const a of amounts) {
    const abs = a < 0n ? -a : a;
    out.add(normMoney(formatMoney(abs)));
  }
  return out;
}

/** The owner's email after a scheduled review that proposes something. Pure. */
export function reviewMail(v: {
  firstName: string;
  businessName: string;
  budgetName: string;
  proposals: number;
  link: string;
}): { subject: string; text: string } {
  const n = v.proposals === 1 ? '1 adjustment' : `${v.proposals} adjustments`;
  return {
    subject: `Budget review: ${n} to look at for ${v.businessName}`,
    text: [
      v.firstName ? `Hello ${v.firstName},` : 'Hello,',
      `The Living Budget review of ${v.budgetName} compared the plan with your books and proposes ${n}.`,
      'Nothing changed yet. Accept or decline each one; an accepted change sets the rates new estimates use, and estimates already sent keep their prices.',
      `Open the budget: ${v.link}`,
      'You can change how often this runs, or turn it off, on the Budget page.',
    ].join('\n\n'),
  };
}
