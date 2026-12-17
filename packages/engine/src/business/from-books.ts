import { divHalfUp, type Ratio } from './formulas';

// A company budget from last year's books (budget fill and checkup). Pure: it reads nothing
// and writes nothing. The books hold what QuickBooks history the move copied (monthly totals
// per account) and everything posted here since, so last year is read the same way for
// every company. Every figure it fills is a starting figure the company edits before it
// activates the budget; nothing here changes a price.

export type BookBucket =
  | 'sales'
  | 'field_labor'
  | 'materials'
  | 'subs'
  | 'rentals'
  | 'job_equipment'
  | 'owner_pay'
  | 'overhead_expense'
  | 'overhead_wage'
  | 'overhead_equipment'
  | 'skip';

export interface BookAccount {
  accountId: string;
  number: string;
  name: string;
  type: string;
  subtype: string | null;
  netCents: bigint;
}

const has = (name: string, re: RegExp) => re.test(name.toLowerCase());

const SUBS = /subcontract|\bsubs?\b|contract labor/;
const RENTALS = /rental|\brent(ed)? equip/;
const LABOR = /labor|labour|wage|payroll|salar/;
const PAYROLL_TAX = /payroll tax|employer tax|futa|suta|workers comp|work comp|unemployment/;
const JOB_EQUIPMENT = /equipment|fuel|\bgas\b|diesel|truck|vehicle|machine|repair|maintenance/;
const OWNER = /owner|officer|guaranteed payment|member pay|shareholder/;
const OH_EQUIPMENT = /depreciation|vehicle|truck|\bauto\b|equipment|fuel|\bgas\b|diesel/;
const SKIP_EXPENSE = /income tax|federal tax|state tax|owner draw|distribution/;

/** Where a books account counts in a company budget, by its type, then its name. */
export function bucketOf(a: Pick<BookAccount, 'type' | 'name' | 'subtype'>): BookBucket {
  const name = a.name;
  if (a.type === 'income') return 'sales';
  if (a.type === 'other_income') return 'skip';
  if (a.type === 'cost_of_goods_sold') {
    if (a.subtype === 'intercompany_labor_cost') return 'field_labor';
    if (has(name, SUBS)) return 'subs';
    if (has(name, RENTALS)) return 'rentals';
    if (has(name, LABOR) || has(name, PAYROLL_TAX)) return 'field_labor';
    if (has(name, JOB_EQUIPMENT)) return 'job_equipment';
    return 'materials';
  }
  if (a.type === 'expense' || a.type === 'other_expense') {
    if (has(name, SKIP_EXPENSE)) return 'skip';
    if (has(name, OWNER)) return 'owner_pay';
    if (has(name, PAYROLL_TAX)) return 'overhead_expense';
    if (has(name, LABOR)) return 'overhead_wage';
    if (has(name, OH_EQUIPMENT)) return 'overhead_equipment';
    return 'overhead_expense';
  }
  return 'skip';
}

/** The amount an account adds to its bucket: income as a positive sale, costs as spent. */
export function amountOf(a: BookAccount): bigint {
  return a.type === 'income' || a.type === 'other_income' ? -a.netCents : a.netCents;
}

/** The last 12 full months before today (YYYY-MM-DD in, inclusive dates out). */
export function lastTwelveMonths(today: string): { from: string; to: string } {
  const y = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7));
  // The month before today's month, then 11 more back.
  const endY = m === 1 ? y - 1 : y;
  const endM = m === 1 ? 12 : m - 1;
  const last = new Date(Date.UTC(endY, endM, 0)).getUTCDate();
  const startY = endM === 12 ? endY : endY - 1;
  const startM = endM === 12 ? 1 : endM + 1;
  const pad = (n: number) => String(n).padStart(2, '0');
  return { from: `${startY}-${pad(startM)}-01`, to: `${endY}-${pad(endM)}-${pad(last)}` };
}

export interface LastYear {
  sales: bigint;
  fieldLabor: bigint;
  materials: bigint;
  subs: bigint;
  rentals: bigint;
  jobEquipment: bigint;
  ownerPay: bigint;
  overhead: bigint;
  jobCosts: bigint;
  grossProfit: bigint;
  netProfit: bigint;
  /** Accounts by bucket with what each added (only positive amounts count). */
  lines: { account: BookAccount; bucket: BookBucket; cents: bigint }[];
  /** Accounts left out, with why: other income, taxes on income, draws, or a negative. */
  skipped: { name: string; cents: bigint; why: string }[];
}

/** Last year's P&L from the books, in budget terms. */
export function lastYearOf(accounts: readonly BookAccount[]): LastYear {
  const t: Record<Exclude<BookBucket, 'skip'>, bigint> = {
    sales: 0n,
    field_labor: 0n,
    materials: 0n,
    subs: 0n,
    rentals: 0n,
    job_equipment: 0n,
    owner_pay: 0n,
    overhead_expense: 0n,
    overhead_wage: 0n,
    overhead_equipment: 0n,
  };
  const lines: LastYear['lines'] = [];
  const skipped: LastYear['skipped'] = [];
  for (const a of accounts) {
    const bucket = bucketOf(a);
    const cents = amountOf(a);
    if (bucket === 'skip') {
      if (cents !== 0n) {
        skipped.push({
          name: a.name,
          cents,
          why:
            a.type === 'other_income'
              ? 'Other income is not sales.'
              : 'Not a cost of running the business.',
        });
      }
      continue;
    }
    if (cents <= 0n) {
      if (cents < 0n) skipped.push({ name: a.name, cents, why: 'It came out below zero.' });
      continue;
    }
    t[bucket] += cents;
    lines.push({ account: a, bucket, cents });
  }
  const overhead = t.overhead_expense + t.overhead_wage + t.overhead_equipment + t.owner_pay;
  const jobCosts = t.field_labor + t.materials + t.subs + t.rentals + t.job_equipment;
  return {
    sales: t.sales,
    fieldLabor: t.field_labor,
    materials: t.materials,
    subs: t.subs,
    rentals: t.rentals,
    jobEquipment: t.job_equipment,
    ownerPay: t.owner_pay,
    overhead,
    jobCosts,
    grossProfit: t.sales - jobCosts,
    netProfit: t.sales - jobCosts - overhead,
    lines,
    skipped,
  };
}

/** Splits an amount by weights, the remainder on the last share, never a lost cent. */
export function allocate(total: bigint, weights: readonly bigint[]): bigint[] {
  const sum = weights.reduce((a, w) => a + (w > 0n ? w : 0n), 0n);
  if (weights.length === 0) return [];
  if (sum <= 0n) return weights.map((_, i) => (i === 0 ? total : 0n));
  let left = total;
  return weights.map((w, i) => {
    if (i === weights.length - 1) return left;
    const share = (total * (w > 0n ? w : 0n)) / sum;
    left -= share;
    return share;
  });
}

/** Grows an amount by a signed percent ratio, half up once. */
export function grown(cents: bigint, growth: Ratio | null): bigint {
  if (!growth || growth.n === 0n) return cents;
  return divHalfUp(cents * (growth.d + growth.n), growth.d);
}

export type OverheadKindOf = 'expense' | 'wage' | 'equipment';

export interface FillDivision {
  id: string;
  name: string;
  active: boolean;
  forecastSalesCents: string | null;
}

export interface FillOverheadLine {
  id: string;
  kind: OverheadKindOf;
  name: string;
  ownerPay: boolean;
  active: boolean;
  amountCents: string;
}

export interface FillMap {
  target: string;
  targetId: string | null;
  accountId: string;
}

export interface FillPlan {
  divisions: {
    id: string;
    name: string;
    priorSalesCents: bigint;
    forecastSalesCents: bigint;
    materialsCents: bigint;
    subsCents: bigint;
  }[];
  rentalsCents: bigint;
  jobEquipmentCents: bigint;
  /** Each overhead account to a line: an existing one (lineId) or a new one. */
  overhead: {
    lineId: string | null;
    kind: OverheadKindOf;
    name: string;
    beforeCents: bigint | null;
    amountCents: bigint;
    accountIds: string[];
  }[];
  ownerPay: { lineId: string | null; amountCents: bigint; accountIds: string[] } | null;
  /** Budget rows to map to books accounts so Budget vs actual reads them. */
  maps: { target: 'materials' | 'subs' | 'rentals' | 'job_equipment'; accountIds: string[] }[];
  fieldLaborCents: bigint;
  notes: string[];
}

const fold = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');

/** The id of the kind of work a fill adds when the budget has none. */
export const NEW_DIVISION = 'new';
export const NEW_DIVISION_NAME = 'All work';

const KIND_OF: Partial<Record<BookBucket, OverheadKindOf>> = {
  overhead_expense: 'expense',
  overhead_wage: 'wage',
  overhead_equipment: 'equipment',
};

/**
 * What a fill from last year's books writes: sales, materials and subs on the kinds of work
 * (split by the sales already planned, else all on the first), rentals and job equipment,
 * one overhead line per overhead account (the line already mapped to it, else one of the
 * same name, else a new line), owner pay, and the account maps Budget vs actual reads.
 */
export function fillPlanOf(input: {
  last: LastYear;
  divisions: readonly FillDivision[];
  overhead: readonly FillOverheadLine[];
  maps: readonly FillMap[];
  growth: Ratio | null;
}): FillPlan {
  const { last } = input;
  const notes: string[] = [];
  const own = input.divisions.filter((d) => d.active);
  // With no kind of work yet, last year's sales go on a new one the fill adds.
  const divisions: FillDivision[] =
    own.length > 0
      ? own
      : [{ id: NEW_DIVISION, name: NEW_DIVISION_NAME, active: true, forecastSalesCents: null }];
  const weights = divisions.map((d) => (d.forecastSalesCents ? BigInt(d.forecastSalesCents) : 0n));
  const weighted = weights.some((w) => w > 0n);
  if (divisions.length > 1 && !weighted) {
    notes.push(
      `Last year's sales, materials and subs all went on ${divisions[0]?.name ?? 'the first kind of work'}. Move each kind of work's share on the Sales and Materials steps.`,
    );
  }
  const sales = allocate(last.sales, weights);
  const materials = allocate(last.materials, weights);
  const subs = allocate(last.subs, weights);
  const outDivisions = divisions.map((d, i) => ({
    id: d.id,
    name: d.name,
    priorSalesCents: sales[i] ?? 0n,
    forecastSalesCents: grown(sales[i] ?? 0n, input.growth),
    materialsCents: grown(materials[i] ?? 0n, input.growth),
    subsCents: grown(subs[i] ?? 0n, input.growth),
  }));

  const lineMaps = input.maps.filter((m) => m.target === 'overhead_line' && m.targetId);
  const byId = new Map(input.overhead.map((o) => [o.id, o]));
  const groups = new Map<string, FillPlan['overhead'][number]>();
  const owner = input.overhead.find((o) => o.ownerPay) ?? null;
  let ownerPay: FillPlan['ownerPay'] = null;
  for (const l of last.lines) {
    if (l.bucket === 'owner_pay') {
      ownerPay ??= { lineId: owner?.id ?? null, amountCents: 0n, accountIds: [] };
      ownerPay.amountCents += l.cents;
      ownerPay.accountIds.push(l.account.accountId);
      continue;
    }
    const kind = KIND_OF[l.bucket];
    if (!kind) continue;
    const mapped = lineMaps.find((m) => m.accountId === l.account.accountId);
    const mappedLine = mapped?.targetId ? byId.get(mapped.targetId) : undefined;
    const named = mappedLine
      ? undefined
      : input.overhead.find((o) => !o.ownerPay && fold(o.name) === fold(l.account.name));
    const line = mappedLine ?? named;
    if (line?.ownerPay) {
      ownerPay ??= { lineId: line.id, amountCents: 0n, accountIds: [] };
      ownerPay.amountCents += l.cents;
      ownerPay.accountIds.push(l.account.accountId);
      continue;
    }
    const key = line ? `line:${line.id}` : `new:${fold(l.account.name)}:${kind}`;
    const g = groups.get(key) ?? {
      lineId: line?.id ?? null,
      kind: line?.kind ?? kind,
      name: line?.name ?? l.account.name.slice(0, 80),
      beforeCents: line ? BigInt(line.amountCents) : null,
      amountCents: 0n,
      accountIds: [],
    };
    g.amountCents += l.cents;
    g.accountIds.push(l.account.accountId);
    groups.set(key, g);
  }
  const overhead = [...groups.values()].map((g) => ({
    ...g,
    amountCents: grown(g.amountCents, input.growth),
  }));
  if (ownerPay) ownerPay.amountCents = grown(ownerPay.amountCents, input.growth);

  const ids = (b: BookBucket) =>
    last.lines.filter((l) => l.bucket === b).map((l) => l.account.accountId);
  const maps: FillPlan['maps'] = [
    { target: 'materials' as const, accountIds: ids('materials') },
    { target: 'subs' as const, accountIds: ids('subs') },
    { target: 'rentals' as const, accountIds: ids('rentals') },
    { target: 'job_equipment' as const, accountIds: ids('job_equipment') },
  ].filter((m) => m.accountIds.length > 0);

  return {
    divisions: outDivisions,
    rentalsCents: grown(last.rentals, input.growth),
    jobEquipmentCents: grown(last.jobEquipment, input.growth),
    overhead,
    ownerPay,
    maps,
    fieldLaborCents: last.fieldLabor,
    notes,
  };
}

// The checkup: the plan next to last year, and what to look at to improve the business.

export type CheckTone = 'warn' | 'idea' | 'good';

export interface CheckItem {
  key: string;
  tone: CheckTone;
  title: string;
  text: string;
  /** The wizard step that fixes it, when there is one. */
  step: number | null;
}

export interface CheckPlan {
  revenueCents: bigint;
  fieldPayrollCents: bigint;
  materialsCents: bigint;
  subsCents: bigint;
  jobCostsCents: bigint;
  overheadCents: bigint;
  netProfitCents: bigint;
  ownerPayCents: bigint;
  unbillablePercent: Ratio | null;
  fieldHours: bigint;
  targetMargin: Ratio | null;
  belowTarget: boolean;
  shortCents: bigint | null;
  activeDivisions: number;
  divisionsWithSales: number;
  /** Each active overhead line with its plan and its mapped books accounts. */
  overheadLines: { id: string; name: string; plannedCents: bigint; accountIds: string[] }[];
}

const money = (c: bigint): string => {
  const neg = c < 0n;
  const abs = neg ? -c : c;
  const dollars = (abs / 100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${neg ? '-' : ''}$${dollars}.${(abs % 100n).toString().padStart(2, '0')}`;
};

/** A share as a one place percent (12.5), or null with no whole. */
export function pctOf(part: bigint, whole: bigint): string | null {
  if (whole <= 0n) return null;
  const tenths = divHalfUp(part * 1000n, whole);
  const neg = tenths < 0n;
  const abs = neg ? -tenths : tenths;
  return `${neg ? '-' : ''}${abs / 10n}.${abs % 10n}`;
}

/** Tenths of a percent of a share (for comparing), or null. */
const tenthsOf = (part: bigint, whole: bigint): bigint | null =>
  whole > 0n ? divHalfUp(part * 1000n, whole) : null;

const pts = (tenths: bigint) => {
  const abs = tenths < 0n ? -tenths : tenths;
  return `${abs / 10n}.${abs % 10n}`;
};

/**
 * Plain checks of a plan against last year's books, each with what to do. It never changes
 * the plan. Thresholds are rules of thumb named in the words, not a made up benchmark.
 */
export function checkup(plan: CheckPlan, last: LastYear | null, months: number): CheckItem[] {
  const items: CheckItem[] = [];
  const add = (i: CheckItem) => items.push(i);
  const rev = plan.revenueCents;

  if (!last || last.sales <= 0n) {
    add({
      key: 'no_books',
      tone: 'idea',
      title: 'No sales in the books for the last 12 months',
      text: 'Move your QuickBooks history in (Books, Import, Move from QuickBooks) or post last year here, and this checkup compares the plan with what really happened.',
      step: null,
    });
  } else {
    if (months > 0 && months < 12) {
      add({
        key: 'short_books',
        tone: 'warn',
        title: `Only ${months} of the last 12 months are in the books`,
        text: 'Last year figures here cover those months only, so they read low. Copy the rest of the history in before you lean on them.',
        step: null,
      });
    }
    // Sales.
    const growth = tenthsOf(rev - last.sales, last.sales);
    if (growth !== null && rev > 0n && growth > 200n) {
      add({
        key: 'sales_jump',
        tone: 'warn',
        title: `Planned sales are up ${pts(growth)}% on last year`,
        text: `That is ${money(rev - last.sales)} more work than last year's ${money(last.sales)}. Make sure the crews, hours and leads in this plan can carry it, or prices built on it will come in too low.`,
        step: 3,
      });
    } else if (growth !== null && rev > 0n && growth < -50n) {
      add({
        key: 'sales_drop',
        tone: 'idea',
        title: `Planned sales are ${pts(growth)}% below last year`,
        text: `Last year sold ${money(last.sales)}. If that is on purpose, check that overhead came down with it; if not, the plan may be leaving work on the table.`,
        step: 3,
      });
    }
    // Last year's profit against the target.
    const lastNet = tenthsOf(last.netProfit, last.sales);
    if (plan.targetMargin && lastNet !== null) {
      const target = divHalfUp(plan.targetMargin.n * 1000n, plan.targetMargin.d);
      if (lastNet < target) {
        const gap = divHalfUp(last.sales * (target - lastNet), 1000n);
        add({
          key: 'last_margin',
          tone: 'idea',
          title: `Last year kept ${pts(lastNet)}% of sales; the target is ${pts(target)}%`,
          text: `On last year's sales that gap is ${money(gap)} a year. Prices, overhead and job costs below show where it can come from.`,
          step: 8,
        });
      }
    }
    // Overhead in total.
    if (last.overhead > 0n && plan.overheadCents > 0n) {
      const change = tenthsOf(plan.overheadCents - last.overhead, last.overhead) ?? 0n;
      if (change < -100n) {
        add({
          key: 'overhead_low',
          tone: 'warn',
          title: `Planned overhead is ${money(last.overhead - plan.overheadCents)} below last year`,
          text: `Last year overhead was ${money(last.overhead)}; the plan has ${money(plan.overheadCents)}. Unless something was cut for good, every price built on this budget will be short.`,
          step: 7,
        });
      } else if (change > 150n) {
        add({
          key: 'overhead_up',
          tone: 'idea',
          title: `Overhead grows ${pts(change)}% on last year`,
          text: `Overhead goes from ${money(last.overhead)} to ${money(plan.overheadCents)}. Check that the sales plan grows enough to carry it.`,
          step: 7,
        });
      }
    }
    // Line by line: planned below what the mapped accounts spent.
    const spent = new Map(last.lines.map((l) => [l.account.accountId, l.cents]));
    const under = plan.overheadLines
      .map((o) => ({ ...o, actual: o.accountIds.reduce((t, id) => t + (spent.get(id) ?? 0n), 0n) }))
      .filter((o) => o.actual > 100000n && o.plannedCents * 10n < o.actual * 9n)
      .sort((a, b) => (b.actual - b.plannedCents > a.actual - a.plannedCents ? 1 : -1))
      .slice(0, 3);
    if (under.length) {
      add({
        key: 'lines_under',
        tone: 'warn',
        title: 'Some overhead lines are below what you spent last year',
        text: under
          .map((o) => `${o.name}: planned ${money(o.plannedCents)}, spent ${money(o.actual)}`)
          .join('. ')
          .concat('.'),
        step: 7,
      });
    }
    // Costs from last year that are in no line of the plan.
    const mapped = new Set(plan.overheadLines.flatMap((o) => o.accountIds));
    const missingCosts = last.lines
      .filter(
        (l) =>
          (l.bucket === 'overhead_expense' ||
            l.bucket === 'overhead_wage' ||
            l.bucket === 'overhead_equipment') &&
          !mapped.has(l.account.accountId) &&
          l.cents >= 50000n,
      )
      .sort((a, b) => (b.cents > a.cents ? 1 : -1));
    if (missingCosts.length) {
      const shown = missingCosts.slice(0, 5);
      const total = missingCosts.reduce((t, l) => t + l.cents, 0n);
      add({
        key: 'costs_missing',
        tone: 'warn',
        title: `${money(total)} of last year's overhead is not in any budget line`,
        text: `${shown.map((l) => `${l.account.name} ${money(l.cents)}`).join(', ')}${missingCosts.length > shown.length ? ` and ${missingCosts.length - shown.length} more` : ''}. Add a line for each, or Fill from last year's books on step 1 to add them.`,
        step: 7,
      });
    }
    // Materials and subs as a share of sales.
    const lastMat = tenthsOf(last.materials + last.subs, last.sales);
    const planMat = tenthsOf(plan.materialsCents + plan.subsCents, rev);
    if (lastMat !== null && planMat !== null && lastMat - planMat > 30n) {
      add({
        key: 'materials_low',
        tone: 'warn',
        title: `Materials and subs are ${pts(planMat)}% of sales in the plan, ${pts(lastMat)}% last year`,
        text: 'A plan that assumes cheaper job costs than you have had makes estimates look more profitable than they are. Use last year as the floor unless your buying has changed.',
        step: 6,
      });
    }
    // Field labor.
    if (last.fieldLabor > 0n) {
      if (plan.fieldPayrollCents > 0n && plan.fieldPayrollCents * 10n < last.fieldLabor * 9n) {
        add({
          key: 'labor_low',
          tone: 'warn',
          title: 'Field payroll is below last year',
          text: `The books show ${money(last.fieldLabor)} of field labor last year; the plan has ${money(plan.fieldPayrollCents)} with burden. Check head counts, hours and raises on the Field labor step.`,
          step: 4,
        });
      } else if (plan.fieldPayrollCents === 0n) {
        add({
          key: 'labor_missing',
          tone: 'warn',
          title: 'No field labor in the plan yet',
          text: `The books show ${money(last.fieldLabor)} of field labor last year. Add your crew on the Field labor step.`,
          step: 4,
        });
      }
      const laborShare = tenthsOf(last.fieldLabor, last.sales);
      if (laborShare !== null && laborShare > 400n) {
        add({
          key: 'labor_heavy',
          tone: 'idea',
          title: `Field labor took ${pts(laborShare)}% of sales last year`,
          text: 'That is high for most trades. Look at crew size per job, drive and shop time, and whether labor rates were raised with wages.',
          step: 8,
        });
      }
    }
    // Gross margin promised against last year's.
    const lastGross = tenthsOf(last.grossProfit, last.sales);
    const planGross = tenthsOf(rev - plan.jobCostsCents, rev);
    if (lastGross !== null && planGross !== null && planGross - lastGross > 50n) {
      add({
        key: 'gross_optimistic',
        tone: 'warn',
        title: `The plan keeps ${pts(planGross)}% gross margin; last year kept ${pts(lastGross)}%`,
        text: 'Either prices go up or job costs come down this year. Write down which, or set the plan nearer last year.',
        step: 6,
      });
    }
    // Biggest overhead costs: the place to shop around first.
    const biggest = last.lines
      .filter((l) => l.bucket.startsWith('overhead_'))
      .sort((a, b) => (b.cents > a.cents ? 1 : -1))
      .slice(0, 3);
    if (biggest.length && last.overhead > 0n) {
      const share = biggest.reduce((t, l) => t + l.cents, 0n);
      add({
        key: 'biggest_overhead',
        tone: 'idea',
        title: `Three costs make up ${pctOf(share, last.overhead) ?? '0.0'}% of last year's overhead`,
        text: `${biggest.map((l) => `${l.account.name} ${money(l.cents)}`).join(', ')}. Quote or renegotiate these first: 5% off them is ${money(divHalfUp(share * 5n, 100n))} a year.`,
        step: 7,
      });
    }
  }

  // Checks of the plan itself.
  if (plan.ownerPayCents <= 0n) {
    add({
      key: 'owner_pay',
      tone: 'warn',
      title: 'The owner is not paid in this plan',
      text: 'Put a fair wage for your own work in overhead, even if you take draws. Otherwise prices only cover the business when you work for free.',
      step: 7,
    });
  }
  if (plan.belowTarget && plan.shortCents && rev > 0n) {
    const lift = pctOf(plan.shortCents, rev);
    add({
      key: 'below_target',
      tone: 'warn',
      title: `Short of the target by ${money(plan.shortCents)}`,
      text: `About ${lift ?? '0.0'}% more on selling prices closes it, or cut the same from overhead. A pricing adjustment on the Sales step shows the effect.`,
      step: 3,
    });
  }
  if (plan.unbillablePercent) {
    const u = divHalfUp(plan.unbillablePercent.n * 1000n, plan.unbillablePercent.d);
    if (u > 250n && plan.fieldHours > 0n) {
      const back = divHalfUp(plan.fieldHours * 5n, 100n);
      add({
        key: 'unbillable',
        tone: 'idea',
        title: `${pts(u)}% of field hours are unbillable`,
        text: `Every 5 points won back from drive, shop and wait time is about ${back.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',')} more billable hours a year. Tighter routes and loading the night before are the usual places.`,
        step: 8,
      });
    }
  }
  if (plan.activeDivisions > 1 && plan.divisionsWithSales === 1) {
    add({
      key: 'one_division',
      tone: 'idea',
      title: 'All sales sit on one kind of work',
      text: 'Split the sales across your kinds of work so each one carries its share of overhead and you can see which one earns the most.',
      step: 3,
    });
  }
  if (!items.some((i) => i.tone === 'warn')) {
    add({
      key: 'all_good',
      tone: 'good',
      title: 'Nothing stands out against last year',
      text: 'The plan is in line with your books. The ideas above are still worth a look.',
      step: null,
    });
  }
  return items;
}

// The living budget: this year's books against the plan, all year, with adjustments the
// company accepts one at a time. A forecast for the year follows last year's pattern when
// last year is in the books (so a seasonal business is not read at its busy month's pace),
// else this year's pace so far. With the live budget on, the company may pick a window
// instead (David, 12/15/2026: "It should use a user-defined trailing timeline to calculate
// the next user future defined timeline"): the pace of its last few months carries through
// the months it looks ahead, and the plan holds for the months after.

export interface DriftLine {
  id: string;
  name: string;
  plannedCents: bigint;
  accountIds: string[];
}

export interface Suggestion {
  key: string;
  kind: 'sales' | 'overhead_line' | 'new_line';
  title: string;
  text: string;
  fromCents: bigint;
  toCents: bigint;
  lineId: string | null;
  lineKind: OverheadKindOf | null;
  name: string | null;
  accountIds: string[];
}

/**
 * A forecast window the company picked: the months it looks back over (their totals and the
 * months in them that have postings) and the months it looks ahead, never past the year end.
 */
export interface TrailingWindow {
  lookBack: LastYear;
  /** Months in the look back that have postings; the pace divides by these, 1 or more. */
  lookBackMonths: number;
  /** The months picked to look back over, for the words. */
  pickedBack: number;
  /** The months ahead the pace carries through, 0 to the months left in the year. */
  ahead: number;
  /** True when the company looks ahead to the end of the year. */
  restOfYear: boolean;
}

export interface DriftView {
  monthsDone: number;
  basis: 'last_year_pattern' | 'pace' | 'trailing';
  /** With a picked window: the months looked back over and ahead. */
  window: { back: number; ahead: number; restOfYear: boolean } | null;
  salesSoFarCents: bigint;
  salesForecastCents: bigint;
  overheadSoFarCents: bigint;
  overheadForecastCents: bigint;
  netSoFarCents: bigint;
  suggestions: Suggestion[];
}

/** Rounded to whole dollars, half up. */
const dollarsOnly = (c: bigint) => divHalfUp(c, 100n) * 100n;

/** The year's forecast of an amount from its months so far. */
export function forecastYear(
  soFar: bigint,
  priorSame: bigint | null,
  priorFull: bigint | null,
  monthsDone: number,
): bigint {
  if (monthsDone >= 12) return soFar;
  if (priorSame && priorSame > 0n && priorFull && priorFull >= priorSame) {
    return divHalfUp(soFar * priorFull, priorSame);
  }
  return monthsDone > 0 ? divHalfUp(soFar * 12n, BigInt(monthsDone)) : soFar;
}

/**
 * The year's figure from a picked window: what the books show so far, the pace of the look
 * back months carried through the months ahead, and the plan's own monthly share for any
 * months after those.
 */
export function forecastWindow(
  soFar: bigint,
  lookBackCents: bigint,
  lookBackMonths: number,
  ahead: number,
  plannedYear: bigint,
  monthsDone: number,
): bigint {
  const left = Math.max(0, 12 - monthsDone);
  const a = Math.min(Math.max(0, ahead), left);
  const after = left - a;
  const pace =
    a > 0 && lookBackMonths > 0 ? divHalfUp(lookBackCents * BigInt(a), BigInt(lookBackMonths)) : 0n;
  const rest = after > 0 ? divHalfUp(plannedYear * BigInt(after), 12n) : 0n;
  return soFar + pace + rest;
}

/**
 * When a change is worth an adjustment (David, 12/15/2026: "Many of these numbers and
 * timelines should be variable"). The live budget's owner settings fill these; with the live
 * budget off the checkup uses DRIFT_LIMITS, today's values.
 */
export interface DriftLimits {
  /** Full months of the year in the books before anything is suggested. */
  minMonths: number;
  /** Sales: suggest when the year runs more than this percent off plan... */
  salesPct: number;
  /** ...and by at least this much. */
  salesMinCents: bigint;
  /** An overhead line heading more than this percent over its plan... */
  overPct: number;
  /** ...or more than this percent under it... */
  underPct: number;
  /** ...by at least this much. */
  lineMinCents: bigint;
  /** A cost no line holds, once its year reaches this much. */
  newLineMinCents: bigint;
}

export const DRIFT_LIMITS: DriftLimits = {
  minMonths: 2,
  salesPct: 10,
  salesMinCents: 500000n,
  overPct: 10,
  underPct: 20,
  lineMinCents: 100000n,
  newLineMinCents: 100000n,
};

/** True when a change is more than a percent of its base. */
const morePct = (change: bigint, base: bigint, pct: number) => change * 100n > base * BigInt(pct);

/** A month count in words: "1 month", "3 months". */
const monthsWord = (n: number) => `${n} month${n === 1 ? '' : 's'}`;

const amountsById = (y: LastYear | null) =>
  new Map((y?.lines ?? []).map((l) => [l.account.accountId, l.cents]));

/**
 * Where this year is heading against the plan, and the adjustments worth taking: sales
 * when the year runs more than 10% off plan, an overhead line heading 10% over (or 20%
 * under), and a cost the books show that no line holds. Needs two full months of the
 * budget year; before that it suggests nothing.
 */
export function driftOf(input: {
  monthsDone: number;
  ytd: LastYear;
  priorSame: LastYear | null;
  priorFull: LastYear | null;
  planSalesCents: bigint;
  overheadLines: readonly DriftLine[];
  /** A window the company picked; with none, last year's pattern or this year's pace. */
  window?: TrailingWindow | null;
  limits?: DriftLimits;
}): DriftView {
  const { monthsDone, ytd } = input;
  const lim = input.limits ?? DRIFT_LIMITS;
  const w = input.window ?? null;
  if (w) return driftOfWindow({ ...input, window: w, limits: lim });
  const pattern =
    !!input.priorSame &&
    input.priorSame.sales > 0n &&
    !!input.priorFull &&
    input.priorFull.sales > 0n;
  const same = amountsById(input.priorSame);
  const full = amountsById(input.priorFull);
  /** The year's forecast, and whether last year's pattern was there to follow. */
  const fcOf = (soFar: bigint, ids: readonly string[] | null, which: 'sales' | 'overhead') => {
    if (!pattern) return { v: forecastYear(soFar, null, null, monthsDone), p: false };
    let s: bigint | null;
    let f: bigint | null;
    if (ids === null) {
      s = (which === 'sales' ? input.priorSame?.sales : input.priorSame?.overhead) ?? null;
      f = (which === 'sales' ? input.priorFull?.sales : input.priorFull?.overhead) ?? null;
    } else {
      s = ids.reduce((t, id) => t + (same.get(id) ?? 0n), 0n);
      f = ids.reduce((t, id) => t + (full.get(id) ?? 0n), 0n);
    }
    const p = !!s && s > 0n && !!f && f >= s;
    return { v: forecastYear(soFar, p ? s : null, p ? f : null, monthsDone), p };
  };
  const fc = (soFar: bigint, ids: readonly string[] | null, which: 'sales' | 'overhead') =>
    fcOf(soFar, ids, which).v;
  const basisOf = (p: boolean) => (p ? "on last year's pattern" : "at this year's pace");
  const basisText = basisOf(pattern);
  const suggestions: Suggestion[] = [];
  const salesForecast = fc(ytd.sales, null, 'sales');
  const overheadForecast = fc(ytd.overhead, null, 'overhead');
  if (monthsDone >= lim.minMonths) {
    const plan = input.planSalesCents;
    const diff = salesForecast - plan;
    const abs = diff < 0n ? -diff : diff;
    if (
      plan > 0n &&
      ytd.sales > 0n &&
      morePct(abs, plan, lim.salesPct) &&
      abs >= lim.salesMinCents
    ) {
      const to = divHalfUp(salesForecast, 10000n) * 10000n;
      suggestions.push({
        key: 'sales',
        kind: 'sales',
        title: diff > 0n ? 'Sales are running ahead of plan' : 'Sales are running behind plan',
        text: `${money(ytd.sales)} in ${monthsDone} months points to ${money(salesForecast)} for the year ${basisText}, against a plan of ${money(plan)}. Moving the plan keeps overhead spread over the work you are really doing.`,
        fromCents: plan,
        toCents: to,
        lineId: null,
        lineKind: null,
        name: null,
        accountIds: [],
      });
    }
    const spent = amountsById(ytd);
    for (const o of input.overheadLines) {
      if (o.accountIds.length === 0) continue;
      const soFar = o.accountIds.reduce((t, id) => t + (spent.get(id) ?? 0n), 0n);
      const f = fcOf(soFar, o.accountIds, 'overhead');
      const year = f.v;
      const d = year - o.plannedCents;
      const over = morePct(d, o.plannedCents, lim.overPct) && d >= lim.lineMinCents;
      // Nothing spent yet may be a bill that comes once a year: never suggest cutting to zero.
      const under =
        soFar > 0n && morePct(-d, o.plannedCents, lim.underPct) && -d >= lim.lineMinCents;
      if (!over && !under) continue;
      suggestions.push({
        key: `line:${o.id}`,
        kind: 'overhead_line',
        title: `${o.name} is heading ${over ? 'over' : 'under'} plan`,
        text: `${money(soFar)} so far points to ${money(year)} for the year ${basisOf(f.p)}; the plan has ${money(o.plannedCents)}.${over ? ' If it will not come back down, raise the plan so prices carry it, then look for a better price on it.' : ' Lowering the plan lets prices come down where the market needs it.'}`,
        fromCents: o.plannedCents,
        toCents: dollarsOnly(year),
        lineId: o.id,
        lineKind: null,
        name: o.name,
        accountIds: [],
      });
    }
    const held = new Set(input.overheadLines.flatMap((o) => o.accountIds));
    for (const l of ytd.lines) {
      const kind = KIND_OF[l.bucket];
      if (!kind || held.has(l.account.accountId)) continue;
      const f = fcOf(l.cents, [l.account.accountId], 'overhead');
      const year = f.v;
      if (year < lim.newLineMinCents) continue;
      suggestions.push({
        key: `new:${l.account.accountId}`,
        kind: 'new_line',
        title: `${l.account.name} is not in the budget`,
        text: `The books show ${money(l.cents)} so far this year, about ${money(year)} for the year ${basisOf(f.p)}. Add it so prices carry it.`,
        fromCents: 0n,
        toCents: dollarsOnly(year),
        lineId: null,
        lineKind: kind,
        name: l.account.name.slice(0, 80),
        accountIds: [l.account.accountId],
      });
    }
  }
  return {
    monthsDone,
    basis: pattern ? 'last_year_pattern' : 'pace',
    window: null,
    salesSoFarCents: ytd.sales,
    salesForecastCents: salesForecast,
    overheadSoFarCents: ytd.overhead,
    overheadForecastCents: overheadForecast,
    netSoFarCents: ytd.netProfit,
    suggestions,
  };
}

/**
 * driftOf with a picked window: each figure is the books so far, the pace of the look back
 * months through the months ahead, and the plan for the months after. The same limits as
 * the pattern forecast decide what is worth an adjustment. The look back may reach into
 * last year, so it works from the first month of the year once two months have postings.
 */
function driftOfWindow(input: {
  monthsDone: number;
  ytd: LastYear;
  planSalesCents: bigint;
  overheadLines: readonly DriftLine[];
  window: TrailingWindow;
  limits: DriftLimits;
}): DriftView {
  const { monthsDone, ytd, window: w, limits: lim } = input;
  const left = Math.max(0, 12 - monthsDone);
  const ahead = Math.min(w.ahead, left);
  const back = amountsById(w.lookBack);
  const spent = amountsById(ytd);
  const sum = (m: Map<string, bigint>, ids: readonly string[]) =>
    ids.reduce((t, id) => t + (m.get(id) ?? 0n), 0n);
  const fc = (soFar: bigint, backCents: bigint, planned: bigint) =>
    forecastWindow(soFar, backCents, w.lookBackMonths, ahead, planned, monthsDone);
  const lookBackWords =
    w.lookBackMonths < w.pickedBack
      ? `the last ${monthsWord(w.lookBackMonths)} in the books (you picked ${w.pickedBack})`
      : `the last ${monthsWord(w.pickedBack)}`;
  const aheadWords =
    ahead === 0
      ? 'with no months left in the year'
      : w.restOfYear || ahead === left
        ? `through the rest of the year`
        : `through the next ${monthsWord(ahead)}, then the plan for the ${monthsWord(left - ahead)} after`;
  const basisText = `at the pace of ${lookBackWords} ${aheadWords}`;
  const plannedOverhead = input.overheadLines.reduce((t, o) => t + o.plannedCents, 0n);
  const salesForecast = fc(ytd.sales, w.lookBack.sales, input.planSalesCents);
  const overheadForecast = fc(ytd.overhead, w.lookBack.overhead, plannedOverhead);
  const suggestions: Suggestion[] = [];
  const enough =
    monthsDone >= lim.minMonths && w.lookBackMonths >= Math.min(2, w.pickedBack) && left > 0;
  if (enough) {
    const plan = input.planSalesCents;
    const diff = salesForecast - plan;
    const abs = diff < 0n ? -diff : diff;
    if (
      plan > 0n &&
      w.lookBack.sales > 0n &&
      morePct(abs, plan, lim.salesPct) &&
      abs >= lim.salesMinCents
    ) {
      suggestions.push({
        key: 'sales',
        kind: 'sales',
        title: diff > 0n ? 'Sales are running ahead of plan' : 'Sales are running behind plan',
        text: `${money(ytd.sales)} so far this year, ${basisText}, points to ${money(salesForecast)} for the year, against a plan of ${money(plan)}. Moving the plan keeps overhead spread over the work you are really doing.`,
        fromCents: plan,
        toCents: divHalfUp(salesForecast, 10000n) * 10000n,
        lineId: null,
        lineKind: null,
        name: null,
        accountIds: [],
      });
    }
    for (const o of input.overheadLines) {
      if (o.accountIds.length === 0) continue;
      const soFar = sum(spent, o.accountIds);
      const backCents = sum(back, o.accountIds);
      const year = fc(soFar, backCents, o.plannedCents);
      const d = year - o.plannedCents;
      const over = morePct(d, o.plannedCents, lim.overPct) && d >= lim.lineMinCents;
      // Nothing in the look back may be a bill that comes once a year: never cut it for that.
      const under =
        backCents > 0n && morePct(-d, o.plannedCents, lim.underPct) && -d >= lim.lineMinCents;
      if (!over && !under) continue;
      suggestions.push({
        key: `line:${o.id}`,
        kind: 'overhead_line',
        title: `${o.name} is heading ${over ? 'over' : 'under'} plan`,
        text: `${money(soFar)} so far this year, ${basisText}, points to ${money(year)} for the year; the plan has ${money(o.plannedCents)}.${over ? ' If it will not come back down, raise the plan so prices carry it, then look for a better price on it.' : ' Lowering the plan lets prices come down where the market needs it.'}`,
        fromCents: o.plannedCents,
        toCents: dollarsOnly(year),
        lineId: o.id,
        lineKind: null,
        name: o.name,
        accountIds: [],
      });
    }
    const held = new Set(input.overheadLines.flatMap((o) => o.accountIds));
    const seen = new Map<string, { account: BookAccount; bucket: BookBucket }>();
    for (const l of [...ytd.lines, ...w.lookBack.lines]) {
      if (!seen.has(l.account.accountId)) seen.set(l.account.accountId, l);
    }
    for (const [id, l] of seen) {
      const kind = KIND_OF[l.bucket];
      if (!kind || held.has(id)) continue;
      const soFar = spent.get(id) ?? 0n;
      const year = fc(soFar, back.get(id) ?? 0n, 0n);
      if (year < lim.newLineMinCents) continue;
      suggestions.push({
        key: `new:${id}`,
        kind: 'new_line',
        title: `${l.account.name} is not in the budget`,
        text: `The books show ${money(soFar)} so far this year; ${basisText} that is about ${money(year)} for the year. Add it so prices carry it.`,
        fromCents: 0n,
        toCents: dollarsOnly(year),
        lineId: null,
        lineKind: kind,
        name: l.account.name.slice(0, 80),
        accountIds: [id],
      });
    }
  }
  return {
    monthsDone,
    basis: 'trailing',
    window: { back: w.pickedBack, ahead, restOfYear: w.restOfYear || ahead === left },
    salesSoFarCents: ytd.sales,
    salesForecastCents: salesForecast,
    overheadSoFarCents: ytd.overhead,
    overheadForecastCents: overheadForecast,
    netSoFarCents: ytd.netProfit,
    suggestions,
  };
}

/** The budget year's months already over on a date, 0 to 12. */
export function monthsDoneIn(budgetYear: number, today: string): number {
  const y = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7));
  if (y < budgetYear) return 0;
  if (y > budgetYear) return 12;
  return m - 1;
}
