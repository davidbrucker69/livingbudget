// Company budget (spec section 4): the pure math. Integer cents and exact fractions, never a
// float. Each displayed money field is rounded half up to the cent once, and the next step
// starts from that shown amount, so every figure on the screen adds up the way it reads.
//
// Profit is always a margin of the selling price (David's rule, Nov 9 2026, tweak T1):
// sell = cost / (1 - margin). 100.00 at 30% is 142.86, never 100.00 x 1.30.
//
// Nothing here has a default rate or percent. Every input is a company figure; a missing
// input gives no answer (null), never zero.

/** An exact non negative fraction n / d, d above zero. */
export interface Ratio {
  n: bigint;
  d: bigint;
}

export const ZERO: Ratio = { n: 0n, d: 1n };
export const ONE: Ratio = { n: 1n, d: 1n };

/** Percent text ("22.5", "30.00") as a fraction of one (22.5% is 2250 / 10000). */
export function percentRatio(text: string): Ratio | null {
  const m = /^(\d{1,3})(?:\.(\d{1,2}))?$/.exec(text.trim());
  if (!m) return null;
  const units = BigInt(m[1] ?? '0') * 100n + BigInt((m[2] ?? '').padEnd(2, '0') || '0');
  return { n: units, d: 10000n };
}

/** A multiplier text ("1.50") as a fraction (150 / 100). */
export function multiplierRatio(text: string): Ratio | null {
  const m = /^(\d{1,2})(?:\.(\d{1,2}))?$/.exec(text.trim());
  if (!m) return null;
  const units = BigInt(m[1] ?? '0') * 100n + BigInt((m[2] ?? '').padEnd(2, '0') || '0');
  return { n: units, d: 100n };
}

/** n / d rounded half up, d above zero, n of any sign (half away from zero). */
export function divHalfUp(n: bigint, d: bigint): bigint {
  if (d <= 0n) throw new Error('divide by zero or a negative');
  const neg = n < 0n;
  const abs = neg ? -n : n;
  const q = (abs * 2n + d) / (d * 2n);
  return neg ? -q : q;
}

/** cents x ratio, half up to the cent. */
export function times(cents: bigint, r: Ratio): bigint {
  return divHalfUp(cents * r.n, r.d);
}

/** cents x (1 + ratio), half up to the cent. */
export function timesOnePlus(cents: bigint, r: Ratio): bigint {
  return divHalfUp(cents * (r.d + r.n), r.d);
}

/** cents / (1 - ratio), half up to the cent; null when the ratio is one or more. */
export function overOneMinus(cents: bigint, r: Ratio): bigint | null {
  if (r.n >= r.d) return null;
  return divHalfUp(cents * r.d, r.d - r.n);
}

/** A ratio as percent text with one decimal place, half up ("23.1"). */
export function ratioPercentText(r: Ratio): string {
  const tenths = divHalfUp(r.n * 1000n, r.d);
  const neg = tenths < 0n;
  const abs = neg ? -tenths : tenths;
  return `${neg ? '-' : ''}${abs / 10n}.${abs % 10n}`;
}

/** A ratio as percent text with two decimal places, half up ("22.50"), for storage. */
export function ratioPercentStored(r: Ratio): string {
  const hundredths = divHalfUp(r.n * 10000n, r.d);
  const neg = hundredths < 0n;
  const abs = neg ? -hundredths : hundredths;
  return `${neg ? '-' : ''}${abs / 100n}.${(abs % 100n).toString().padStart(2, '0')}`;
}

// 4.4 Target profit.

export const MARGIN_REFUSED =
  'Margin has to be less than 100%, because selling price is cost divided by (1 - margin).';

/** Sell = C / (1 - M), with the profit dollars. Null when M is 100% or more. */
export function sellFromBreakeven(
  breakevenCents: bigint,
  margin: Ratio,
): { sellCents: bigint; profitCents: bigint } | null {
  const sell = overOneMinus(breakevenCents, margin);
  if (sell === null) return null;
  return { sellCents: sell, profitCents: sell - breakevenCents };
}

// 4.1 Field labor.

export interface LaborLine {
  payType: 'hourly' | 'salary';
  headcount: number;
  /** Regular hours per person per year (salary rows too: the hours they work in the field). */
  hoursPerPerson: number;
  /** Overtime hours per person per year (hourly only). */
  overtimeHoursPerPerson: number;
  /** Hourly wage in cents (hourly rows). */
  wageCents: bigint | null;
  /** Annual salary in cents (salary rows). */
  salaryCents: bigint | null;
  /** Bonus per person per year in cents. */
  bonusCents: bigint;
}

export interface LaborLineTotals {
  /** Regular plus overtime wages and salary for the row, before bonus and burden. */
  payCents: bigint;
  /** The bonus for the row (head count x bonus). */
  bonusCents: bigint;
  /** Pay plus bonus: the row's Total Wages. */
  wagesCents: bigint;
  /** Field hours of the row: head count x (regular + overtime). */
  hours: bigint;
}

/**
 * One labor row:
 *   hourly: staff x ((hrs x wage) + (OT hrs x wage x OT multiplier) + bonus)
 *   salary: staff x (annual salary + bonus)
 * Overtime dollars are rounded half up once per person, before the head count.
 */
export function laborLineTotals(line: LaborLine, overtime: Ratio | null): LaborLineTotals {
  const staff = BigInt(line.headcount);
  const regular = BigInt(line.hoursPerPerson);
  const ot = line.payType === 'hourly' ? BigInt(line.overtimeHoursPerPerson) : 0n;
  let perPerson = 0n;
  if (line.payType === 'hourly') {
    const wage = line.wageCents ?? 0n;
    const otDollars = ot > 0n && overtime ? times(wage * ot, overtime) : 0n;
    perPerson = regular * wage + otDollars;
  } else {
    perPerson = line.salaryCents ?? 0n;
  }
  const pay = staff * perPerson;
  const bonus = staff * line.bonusCents;
  return {
    payCents: pay,
    bonusCents: bonus,
    wagesCents: pay + bonus,
    hours: staff * (regular + ot),
  };
}

/**
 * The blended wage per hour of a row (4.2: regular and OT dollars over all its hours, so W
 * carries the planned overtime mix). Bonus is not in W. Null when the row has no hours.
 */
export function blendedWageCents(line: LaborLine, overtime: Ratio | null): bigint | null {
  const t = laborLineTotals(line, overtime);
  if (t.hours <= 0n) return null;
  return divHalfUp(t.payCents, t.hours);
}

export type BurdenInput =
  | { kind: 'calculator'; costsCents: bigint }
  | { kind: 'estimate'; percent: Ratio };

/** Burden % = labor burden costs / total field wages; or the typed starting estimate. */
export function burdenRatio(burden: BurdenInput, totalWagesCents: bigint): Ratio | null {
  if (burden.kind === 'estimate') return burden.percent;
  if (totalWagesCents <= 0n) return null;
  return { n: burden.costsCents, d: totalWagesCents };
}

export interface FieldPayroll {
  totalWagesCents: bigint;
  totalBurdenCents: bigint;
  fieldPayrollCents: bigint;
  /** H_field: regular plus overtime hours of every row. */
  fieldHours: bigint;
  burden: Ratio | null;
}

/** Total Wages, Total Burden = Total Wages x Burden %, Field Payroll = the two together. */
export function fieldPayroll(
  lines: readonly LaborLine[],
  overtime: Ratio | null,
  burden: BurdenInput | null,
): FieldPayroll {
  let wages = 0n;
  let hours = 0n;
  for (const l of lines) {
    const t = laborLineTotals(l, overtime);
    wages += t.wagesCents;
    hours += t.hours;
  }
  const b = burden ? burdenRatio(burden, wages) : null;
  // The calculator's burden is the typed costs exactly; an estimate is wages x percent.
  const totalBurden =
    burden?.kind === 'calculator' && b ? burden.costsCents : b ? times(wages, b) : 0n;
  return {
    totalWagesCents: wages,
    totalBurdenCents: totalBurden,
    fieldPayrollCents: wages + totalBurden,
    fieldHours: hours,
    burden: b,
  };
}

// 4.2 Unbillable.

/** H_billable = H_field x (1 - U), as an exact fraction of hours. */
export function billableHours(fieldHours: bigint, unbillable: Ratio): Ratio {
  return { n: fieldHours * (unbillable.d - unbillable.n), d: unbillable.d };
}

/** Loaded wage per payroll hour = W x (1 + B). */
export function loadedPayrollHour(wageCents: bigint, burden: Ratio): bigint {
  return timesOnePlus(wageCents, burden);
}

/** Loaded wage per billable hour = loaded payroll hour / (1 - U) (tweak T9, the divide method). */
export function loadedBillableHour(loadedPayrollCents: bigint, unbillable: Ratio): bigint | null {
  return overOneMinus(loadedPayrollCents, unbillable);
}

// 4.3 Overhead recovery.

// Six ways a budget reaches a selling price (David, 12/9/2026: "a variety of budget
// implementation to estimating"). The first three spread the overhead dollars of the budget;
// percent_of_sales reads overhead as a share of forecast sales; markup_on_cost and
// target_margin are typed by the company and spread nothing.
export type RecoveryMethod =
  | 'labor_hours'
  | 'split'
  | 'job_costs'
  | 'percent_of_sales'
  | 'markup_on_cost'
  | 'target_margin';

export const RECOVERY_METHODS: readonly RecoveryMethod[] = [
  'labor_hours',
  'split',
  'job_costs',
  'percent_of_sales',
  'markup_on_cost',
  'target_margin',
];

/** What the typed methods need besides the budget: the sales, the target and the typed percents. */
export interface MethodExtras {
  revenueCents: bigint;
  /** The company target net margin, for percent_of_sales. */
  targetMargin: Ratio | null;
  /** markup_on_cost: the typed markup on every cost. */
  markup: Ratio | null;
  /** target_margin: the typed gross margin of the selling price. */
  grossMargin: Ratio | null;
}

export interface JobCosts {
  fieldPayrollCents: bigint;
  equipmentCents: bigint;
  materialsCents: bigint;
  subsCents: bigint;
  rentalsCents: bigint;
}

export interface SplitShares {
  materials: Ratio;
  equipment: Ratio;
  subs: Ratio;
}

export type Recovery =
  | {
      method: 'labor_hours';
      overheadCents: bigint;
      /** OH / H_field, half up to the cent. */
      perLaborHourCents: bigint;
    }
  | {
      method: 'split';
      overheadCents: bigint;
      onMaterialsCents: bigint;
      onEquipmentCents: bigint;
      onSubsCents: bigint;
      remainingForLaborCents: bigint;
      /** OH remaining / Field Payroll. */
      laborPercent: Ratio;
      shares: SplitShares;
    }
  | {
      method: 'job_costs';
      overheadCents: bigint;
      jobCostsCents: bigint;
      /** OH / Job costs. */
      percent: Ratio;
    }
  | {
      method: 'percent_of_sales';
      overheadCents: bigint;
      revenueCents: bigint;
      /** OH / Forecast sales: the share of every sold dollar that pays overhead. */
      ofSales: Ratio;
      /**
       * The same thing as a percent on cost, so sell = cost / (1 - OH% - margin):
       * OH% / (1 - OH% - margin).
       */
      percent: Ratio;
    }
  | {
      method: 'markup_on_cost';
      overheadCents: bigint;
      /** The typed markup: sell = cost x (1 + markup). It covers overhead and profit together. */
      percent: Ratio;
    }
  | {
      method: 'target_margin';
      overheadCents: bigint;
      /** The typed gross margin: sell = cost / (1 - margin). */
      margin: Ratio;
    };

export type RecoveryProblem =
  | 'no_field_hours'
  | 'no_field_payroll'
  | 'no_job_costs'
  | 'shares_over_overhead'
  | 'missing_shares'
  | 'no_sales'
  | 'no_target_margin'
  | 'sales_share_too_high'
  | 'missing_markup'
  | 'missing_gross_margin';

export function jobCostsTotal(c: JobCosts): bigint {
  return c.fieldPayrollCents + c.equipmentCents + c.materialsCents + c.subsCents + c.rentalsCents;
}

/** The overhead recovery of the chosen method, or the reason it cannot be worked out. */
export function overheadRecovery(
  method: RecoveryMethod,
  overheadCents: bigint,
  fieldHours: bigint,
  costs: JobCosts,
  shares: SplitShares | null,
  extras?: MethodExtras,
): Recovery | { problem: RecoveryProblem } {
  if (method === 'percent_of_sales') {
    if (!extras || extras.revenueCents <= 0n) return { problem: 'no_sales' };
    if (!extras.targetMargin) return { problem: 'no_target_margin' };
    const m = extras.targetMargin;
    // 1 - OH / Sales - margin, as one fraction over Sales x m.d.
    const left = extras.revenueCents * m.d - overheadCents * m.d - m.n * extras.revenueCents;
    if (left <= 0n) return { problem: 'sales_share_too_high' };
    return {
      method,
      overheadCents,
      revenueCents: extras.revenueCents,
      ofSales: { n: overheadCents, d: extras.revenueCents },
      percent: { n: overheadCents * m.d, d: left },
    };
  }
  if (method === 'markup_on_cost') {
    if (!extras?.markup) return { problem: 'missing_markup' };
    return { method, overheadCents, percent: extras.markup };
  }
  if (method === 'target_margin') {
    if (!extras?.grossMargin || extras.grossMargin.n >= extras.grossMargin.d) {
      return { problem: 'missing_gross_margin' };
    }
    return { method, overheadCents, margin: extras.grossMargin };
  }
  if (method === 'labor_hours') {
    if (fieldHours <= 0n) return { problem: 'no_field_hours' };
    return {
      method,
      overheadCents,
      perLaborHourCents: divHalfUp(overheadCents, fieldHours),
    };
  }
  if (method === 'split') {
    if (!shares) return { problem: 'missing_shares' };
    const onMaterials = times(costs.materialsCents, shares.materials);
    const onEquipment = times(costs.equipmentCents, shares.equipment);
    const onSubs = times(costs.subsCents, shares.subs);
    const remaining = overheadCents - onMaterials - onEquipment - onSubs;
    if (remaining < 0n) return { problem: 'shares_over_overhead' };
    if (costs.fieldPayrollCents <= 0n) return { problem: 'no_field_payroll' };
    return {
      method,
      overheadCents,
      onMaterialsCents: onMaterials,
      onEquipmentCents: onEquipment,
      onSubsCents: onSubs,
      remainingForLaborCents: remaining,
      laborPercent: { n: remaining, d: costs.fieldPayrollCents },
      shares,
    };
  }
  const total = jobCostsTotal(costs);
  if (total <= 0n) return { problem: 'no_job_costs' };
  return { method, overheadCents, jobCostsCents: total, percent: { n: overheadCents, d: total } };
}

/** The overhead percent a cost type takes under a method (zero when overhead is on labor hours). */
export function overheadShareFor(
  recovery: Recovery,
  type: 'materials' | 'equipment' | 'subs' | 'rentals',
): Ratio {
  // The sales and markup methods price every bought dollar the same way, rentals too.
  if (recovery.method === 'percent_of_sales' || recovery.method === 'markup_on_cost') {
    return recovery.percent;
  }
  if (recovery.method === 'target_margin') return ZERO;
  if (type === 'rentals') return ZERO;
  if (recovery.method === 'labor_hours') return ZERO;
  if (recovery.method === 'job_costs') return recovery.percent;
  return recovery.shares[type];
}

/**
 * The margin a method divides by: the typed gross margin under target_margin, none under
 * markup_on_cost (the markup already holds the profit), else the company target.
 */
export function marginFor(recovery: Recovery, target: Ratio | null): Ratio | null {
  if (recovery.method === 'markup_on_cost') return ZERO;
  if (recovery.method === 'target_margin') return recovery.margin;
  return target;
}

// 4.5 Labor sell rate.

export interface LaborRate {
  wageCents: bigint;
  loadedPayrollCents: bigint;
  loadedBillableCents: bigint;
  /** Overhead added per man hour, in dollars (every method shows dollars). */
  overheadCents: bigint;
  breakevenCents: bigint;
  sellCents: bigint;
  profitCents: bigint;
}

/**
 * Loaded billable cost = (W x (1 + B)) / (1 - U); breakeven = that plus overhead per labor
 * hour (or x (1 + labor overhead %) under the other methods); sell = breakeven / (1 - M).
 */
export function laborSellRate(
  wageCents: bigint,
  burden: Ratio,
  unbillable: Ratio,
  recovery: Recovery,
  margin: Ratio,
): LaborRate | null {
  const payroll = loadedPayrollHour(wageCents, burden);
  const billable = loadedBillableHour(payroll, unbillable);
  if (billable === null) return null;
  let breakeven: bigint;
  if (recovery.method === 'labor_hours') breakeven = billable + recovery.perLaborHourCents;
  else if (recovery.method === 'split') breakeven = timesOnePlus(billable, recovery.laborPercent);
  else if (recovery.method === 'target_margin') breakeven = billable;
  else breakeven = timesOnePlus(billable, recovery.percent);
  const sell = sellFromBreakeven(breakeven, margin);
  if (!sell) return null;
  return {
    wageCents,
    loadedPayrollCents: payroll,
    loadedBillableCents: billable,
    overheadCents: breakeven - billable,
    breakevenCents: breakeven,
    sellCents: sell.sellCents,
    profitCents: sell.profitCents,
  };
}

// 4.7 Purchased items.

export interface ItemSell {
  costCents: bigint;
  overheadCents: bigint;
  breakevenCents: bigint;
  sellCents: bigint;
  profitCents: bigint;
}

/**
 * Breakeven = cost, or cost x (1 + type OH %) when a method puts overhead on the type;
 * sell = breakeven / (1 - margin). Rentals never take overhead again.
 */
export function itemSell(costCents: bigint, overheadShare: Ratio, margin: Ratio): ItemSell | null {
  const breakeven = timesOnePlus(costCents, overheadShare);
  const sell = sellFromBreakeven(breakeven, margin);
  if (!sell) return null;
  return {
    costCents,
    overheadCents: breakeven - costCents,
    breakevenCents: breakeven,
    sellCents: sell.sellCents,
    profitCents: sell.profitCents,
  };
}

// 4.8 Forecast P&L.

export interface PlanInput {
  revenueCents: bigint;
  costs: JobCosts;
  overheadCents: bigint;
  fieldHours: bigint;
  unbillable: Ratio | null;
}

export interface Plan {
  revenueCents: bigint;
  jobCostsCents: bigint;
  grossProfitCents: bigint;
  overheadCents: bigint;
  netProfitCents: bigint;
  /** Net Profit / Total Revenue; null with no revenue. */
  netMargin: Ratio | null;
  /** H_billable, rounded half up to a tenth of an hour for display. */
  billableHoursTenths: bigint | null;
  /** Total Revenue / H_billable, half up to the cent. */
  revenuePerManHourCents: bigint | null;
  throughputCents: bigint;
  throughputPerHourCents: bigint | null;
}

/** Signed n / d as a ratio (net margin may be below zero). */
function signedRatio(n: bigint, d: bigint): Ratio {
  return { n, d };
}

export function forecastPlan(p: PlanInput): Plan {
  const jobCosts = jobCostsTotal(p.costs);
  const gross = p.revenueCents - jobCosts;
  const net = gross - p.overheadCents;
  const throughput =
    p.revenueCents - p.costs.materialsCents - p.costs.subsCents - p.costs.rentalsCents;
  const billable = p.unbillable ? billableHours(p.fieldHours, p.unbillable) : null;
  const hasBillable = billable !== null && billable.n > 0n;
  return {
    revenueCents: p.revenueCents,
    jobCostsCents: jobCosts,
    grossProfitCents: gross,
    overheadCents: p.overheadCents,
    netProfitCents: net,
    netMargin: p.revenueCents > 0n ? signedRatio(net, p.revenueCents) : null,
    billableHoursTenths: billable ? divHalfUp(billable.n * 10n, billable.d) : null,
    revenuePerManHourCents: hasBillable ? divHalfUp(p.revenueCents * billable.d, billable.n) : null,
    throughputCents: throughput,
    throughputPerHourCents: hasBillable ? divHalfUp(throughput * billable.d, billable.n) : null,
  };
}

/** True when a signed ratio a is below b (both with positive denominators). */
export function below(a: Ratio, b: Ratio): boolean {
  return a.n * b.d < b.n * a.d;
}

/** Overhead dollars as a percent of a base, for the review pane (the 37% vs 204% note). */
export function shareOf(partCents: bigint, wholeCents: bigint): Ratio | null {
  return wholeCents > 0n ? { n: partCents, d: wholeCents } : null;
}

// 4.6 Equipment annual recovery and rates (Company budget PR 3).

export type EquipmentCalculator = 'owned' | 'leased' | 'group' | 'custom';

export interface EquipmentInput {
  calculator: EquipmentCalculator;
  quantity: number;
  replacementCostCents: bigint | null;
  resaleCents: bigint;
  lifeYears: number | null;
  /** Inflation or interest, a fraction; zero when the company leaves it empty. */
  inflation: Ratio;
  monthlyPaymentCents: bigint | null;
  monthsInUse: number | null;
  customAnnualCents: bigint | null;
  /** Group rows: the annual recovery of each member, already worked out. */
  memberAnnualCents: readonly bigint[];
}

/**
 * The annual recovery of one unit, or null when an input is missing:
 *   owned:  (replacement - resale) / life + replacement x inflation
 *   leased: monthly payment x months in use
 *   group:  the sum of the members' annual amounts
 *   custom: the typed annual amount
 */
export function annualRecoveryPerUnit(e: EquipmentInput): bigint | null {
  if (e.calculator === 'owned') {
    if (e.replacementCostCents === null || !e.lifeYears || e.lifeYears <= 0) return null;
    const life = BigInt(e.lifeYears);
    const r = e.replacementCostCents;
    const spread = r - e.resaleCents;
    if (spread < 0n) return null;
    // One rounding: ((R - S) x d + R x n x life) / (life x d).
    return divHalfUp(spread * e.inflation.d + r * e.inflation.n * life, life * e.inflation.d);
  }
  if (e.calculator === 'leased') {
    if (e.monthlyPaymentCents === null || e.monthsInUse === null) return null;
    return e.monthlyPaymentCents * BigInt(e.monthsInUse);
  }
  if (e.calculator === 'group') {
    return e.memberAnnualCents.reduce((t, c) => t + c, 0n);
  }
  return e.customAnnualCents;
}

export interface EquipmentOperating {
  maintenanceCents: bigint;
  insuranceCents: bigint;
  licenseCents: bigint;
  fuelCents: bigint;
}

export interface EquipmentRate {
  annualRecoveryCents: bigint;
  annualOwningOperatingCents: bigint;
  costPerHourCents: bigint | null;
  costPerDayCents: bigint | null;
  breakevenPerHourCents: bigint | null;
  sellPerHourCents: bigint | null;
  sellPerDayCents: bigint | null;
}

/**
 * Annual owning and operating = quantity x annual recovery + maintenance + insurance +
 * license + fuel; cost per hour = that / forecast billable hours; cost per day = cost per
 * hour x hours in a typical day; breakeven = cost x (1 + equipment overhead share); sell =
 * breakeven / (1 - M). No billable hours gives no rate (the row asks for them).
 */
export function equipmentRate(
  perUnitCents: bigint,
  quantity: number,
  op: EquipmentOperating,
  billableHours: number | null,
  hoursPerDay: number | null,
  overheadShare: Ratio | null,
  margin: Ratio | null,
): EquipmentRate {
  const recovery = perUnitCents * BigInt(quantity);
  const annual =
    recovery + op.maintenanceCents + op.insuranceCents + op.licenseCents + op.fuelCents;
  const perHour =
    billableHours && billableHours > 0 ? divHalfUp(annual, BigInt(billableHours)) : null;
  const perDay =
    perHour !== null && hoursPerDay ? times(perHour, { n: BigInt(hoursPerDay), d: 1n }) : null;
  const breakeven = perHour !== null && overheadShare ? timesOnePlus(perHour, overheadShare) : null;
  const sell = breakeven !== null && margin ? overOneMinus(breakeven, margin) : null;
  const sellDay =
    perDay !== null && overheadShare && margin
      ? overOneMinus(timesOnePlus(perDay, overheadShare), margin)
      : null;
  return {
    annualRecoveryCents: recovery,
    annualOwningOperatingCents: annual,
    costPerHourCents: perHour,
    costPerDayCents: perDay,
    breakevenPerHourCents: breakeven,
    sellPerHourCents: sell,
    sellPerDayCents: sellDay,
  };
}
