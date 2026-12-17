// Worked examples for Step 9 of the company budget, "How overhead is recovered" (David,
// 12/15/2026: "can we offer explanations of these"). One made up company and two made up
// jobs, priced six ways by the same math the budget uses (formulas.ts), so the example on the
// screen can never drift from what the budget really does. Every figure is invented.

import {
  ZERO,
  itemSell,
  marginFor,
  overheadRecovery,
  overheadShareFor,
  percentRatio,
  ratioPercentText,
  sellFromBreakeven,
  times,
  timesOnePlus,
  type JobCosts,
  type Ratio,
  type Recovery,
  type RecoveryMethod,
  type SplitShares,
} from './formulas';

const pct = (t: string): Ratio => percentRatio(t) as Ratio;

/** The made up company year every example uses. */
export const EXAMPLE_YEAR = {
  overheadCents: 15000000n,
  fieldHours: 6000n,
  /** Loaded cost of one billable field hour. */
  laborHourCents: 4000n,
  costs: {
    fieldPayrollCents: 24000000n,
    materialsCents: 24000000n,
    equipmentCents: 6000000n,
    subsCents: 6000000n,
    rentalsCents: 0n,
  } satisfies JobCosts,
  salesCents: 90000000n,
  /** Target net profit (margin of the selling price). */
  targetPercent: '10',
  /** The small percent the split method puts on materials, equipment and subs. */
  splitPercent: '5',
  markupPercent: '50',
  grossMarginPercent: '35',
} as const;

export interface ExampleJob {
  key: 'labor' | 'materials';
  name: string;
  /** The short name for a table column. */
  short: string;
  hours: bigint;
  materialsCents: bigint;
  equipmentCents: bigint;
  subsCents: bigint;
}

/** Two jobs with the same crew hours: one mostly labor, one mostly bought items. */
export const EXAMPLE_JOBS: readonly ExampleJob[] = [
  {
    key: 'labor',
    name: 'Labor heavy job (a lawn or cleanup crew day)',
    short: 'Crew day',
    hours: 20n,
    materialsCents: 10000n,
    equipmentCents: 10000n,
    subsCents: 0n,
  },
  {
    key: 'materials',
    name: 'Material heavy job (a pool or patio install)',
    short: 'Install',
    hours: 20n,
    materialsCents: 300000n,
    equipmentCents: 20000n,
    subsCents: 100000n,
  },
];

export interface ExamplePrice {
  costCents: bigint;
  overheadCents: bigint;
  priceCents: bigint;
  /** What is left after cost and overhead, where the method splits them; null where it does not. */
  profitCents: bigint | null;
}

function exampleRecovery(method: RecoveryMethod): Recovery {
  const y = EXAMPLE_YEAR;
  const split = pct(y.splitPercent);
  const shares: SplitShares = { materials: split, equipment: split, subs: split };
  const r = overheadRecovery(method, y.overheadCents, y.fieldHours, y.costs, shares, {
    revenueCents: y.salesCents,
    targetMargin: pct(y.targetPercent),
    markup: pct(y.markupPercent),
    grossMargin: pct(y.grossMarginPercent),
  });
  if ('problem' in r) throw new Error(`example cannot be worked out: ${r.problem}`);
  return r;
}

/** Overhead on one billable labor hour under a method, as the labor sell rate adds it. */
function laborHourBreakeven(r: Recovery, hourCents: bigint): bigint {
  if (r.method === 'labor_hours') return hourCents + r.perLaborHourCents;
  if (r.method === 'split') return timesOnePlus(hourCents, r.laborPercent);
  if (r.method === 'target_margin') return hourCents;
  return timesOnePlus(hourCents, r.percent);
}

/** One job priced by one method: the labor rate times the hours, plus each bought item. */
export function examplePrice(method: RecoveryMethod, job: ExampleJob): ExamplePrice {
  const r = exampleRecovery(method);
  const margin = marginFor(r, pct(EXAMPLE_YEAR.targetPercent)) ?? ZERO;
  const hourCost = EXAMPLE_YEAR.laborHourCents;
  const hourBreakeven = laborHourBreakeven(r, hourCost);
  const hourSell = sellFromBreakeven(hourBreakeven, margin);
  if (!hourSell) throw new Error('example margin is 100% or more');
  let cost = hourCost * job.hours;
  let breakeven = hourBreakeven * job.hours;
  let price = hourSell.sellCents * job.hours;
  for (const [type, c] of [
    ['materials', job.materialsCents],
    ['equipment', job.equipmentCents],
    ['subs', job.subsCents],
  ] as const) {
    if (c === 0n) continue;
    const s = itemSell(c, overheadShareFor(r, type), margin);
    if (!s) throw new Error('example margin is 100% or more');
    cost += c;
    breakeven += s.breakevenCents;
    price += s.sellCents;
  }
  const split = r.method === 'labor_hours' || r.method === 'split' || r.method === 'job_costs';
  const sales = r.method === 'percent_of_sales';
  // Under percent of sales the overhead is its share of the price; the others add it to cost.
  const overhead = sales ? times(price, r.ofSales) : breakeven - cost;
  return {
    costCents: cost,
    overheadCents: split || sales ? overhead : 0n,
    priceCents: price,
    profitCents: split || sales ? price - cost - overhead : null,
  };
}

/** The numbers the method explanations quote, worked out by the budget math. */
export function exampleFacts() {
  const y = EXAMPLE_YEAR;
  const lh = exampleRecovery('labor_hours');
  const sp = exampleRecovery('split');
  const jc = exampleRecovery('job_costs');
  const ps = exampleRecovery('percent_of_sales');
  return {
    perHourCents: lh.method === 'labor_hours' ? lh.perLaborHourCents : 0n,
    splitOnLaborPercent: sp.method === 'split' ? ratioPercentText(sp.laborPercent) : '',
    splitLeftForLaborCents: sp.method === 'split' ? sp.remainingForLaborCents : 0n,
    splitPerHourCents: sp.method === 'split' ? times(y.laborHourCents, sp.laborPercent) : 0n,
    jobCostsCents: jc.method === 'job_costs' ? jc.jobCostsCents : 0n,
    jobCostsPercent: jc.method === 'job_costs' ? ratioPercentText(jc.percent) : '',
    salesSharePercent: ps.method === 'percent_of_sales' ? ratioPercentText(ps.ofSales) : '',
    salesOnCostPercent: ps.method === 'percent_of_sales' ? ratioPercentText(ps.percent) : '',
  };
}
