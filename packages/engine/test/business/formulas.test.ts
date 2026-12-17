import { describe, expect, it } from 'vitest';
import {
  annualRecoveryPerUnit,
  blendedWageCents,
  equipmentRate,
  burdenRatio,
  fieldPayroll,
  forecastPlan,
  itemSell,
  laborLineTotals,
  laborSellRate,
  loadedBillableHour,
  loadedPayrollHour,
  overheadRecovery,
  overheadShareFor,
  percentRatio,
  multiplierRatio,
  ratioPercentText,
  sellFromBreakeven,
  type JobCosts,
  type LaborLine,
  type Ratio,
} from '../../src/business/formulas';

// Company budget formulas (spec section 4), to the cent. Every figure here is a made up test
// input typed by the test, the same way a company types its own budget.

const pct = (t: string): Ratio => percentRatio(t) as Ratio;
const OT = multiplierRatio('1.50') as Ratio;

const hourly = (over: Partial<LaborLine> = {}): LaborLine => ({
  payType: 'hourly',
  headcount: 1,
  hoursPerPerson: 0,
  overtimeHoursPerPerson: 0,
  wageCents: null,
  salaryCents: null,
  bonusCents: 0n,
  ...over,
});

describe('4.4 target profit: margin of the selling price, never a markup', () => {
  it('sells 100.00 at a 30% margin for 142.86, not 130.00', () => {
    const s = sellFromBreakeven(10000n, pct('30'));
    expect(s).toEqual({ sellCents: 14286n, profitCents: 4286n });
    expect(s?.sellCents).not.toBe(13000n);
  });

  it('matches the worked table: 100.00 at 10% and LMN breakeven 98.04 at 10%', () => {
    expect(sellFromBreakeven(10000n, pct('10'))?.sellCents).toBe(11111n);
    const lmn = sellFromBreakeven(9804n, pct('10'));
    expect(lmn).toEqual({ sellCents: 10893n, profitCents: 1089n });
  });

  it('refuses a margin of 100% or more, and 0% sells at cost', () => {
    expect(sellFromBreakeven(10000n, pct('100'))).toBeNull();
    expect(sellFromBreakeven(10000n, pct('0'))?.sellCents).toBe(10000n);
  });

  it('a 30% markup is only a 23.1% margin', () => {
    expect(ratioPercentText({ n: 3000n, d: 13000n })).toBe('23.1');
  });
});

describe('4.1 labor burden and field payroll', () => {
  const lines: LaborLine[] = [
    hourly({
      headcount: 2,
      hoursPerPerson: 2000,
      overtimeHoursPerPerson: 100,
      wageCents: 2500n,
      bonusCents: 50000n,
    }),
    {
      ...hourly(),
      payType: 'salary',
      headcount: 1,
      hoursPerPerson: 2080,
      salaryCents: 6000000n,
      bonusCents: 100000n,
    },
  ];

  it('adds regular, overtime at the multiplier and bonus per person, times the head count', () => {
    // 2 x ((2000 x 25.00) + (100 x 25.00 x 1.5) + 500.00) = 2 x 54,250.00 = 108,500.00
    expect(laborLineTotals(lines[0] as LaborLine, OT)).toEqual({
      payCents: 10750000n,
      bonusCents: 100000n,
      wagesCents: 10850000n,
      hours: 4200n,
    });
    // salary: 1 x (60,000.00 + 1,000.00)
    expect(laborLineTotals(lines[1] as LaborLine, OT).wagesCents).toBe(6100000n);
  });

  it('burden % is costs over total wages, and field payroll is wages plus burden', () => {
    const p = fieldPayroll(lines, OT, { kind: 'calculator', costsCents: 3392000n });
    expect(p.totalWagesCents).toBe(16950000n);
    expect(p.totalBurdenCents).toBe(3392000n);
    expect(p.fieldPayrollCents).toBe(20342000n);
    expect(p.fieldHours).toBe(6280n);
    expect(ratioPercentText(p.burden as Ratio)).toBe('20.0');
    // A starting estimate is wages x the typed percent.
    const e = fieldPayroll(lines, OT, { kind: 'estimate', percent: pct('20') });
    expect(e.totalBurdenCents).toBe(3390000n);
    expect(burdenRatio({ kind: 'calculator', costsCents: 100n }, 0n)).toBeNull();
  });

  it('blends overtime into the wage per hour', () => {
    // (2000 x 25.00 + 100 x 37.50) / 2100 = 25.595..., so 25.60.
    expect(blendedWageCents(lines[0] as LaborLine, OT)).toBe(2560n);
    expect(blendedWageCents(hourly({ hoursPerPerson: 1, wageCents: 2500n }), OT)).toBe(2500n);
    expect(blendedWageCents(hourly({ wageCents: 2500n }), OT)).toBeNull();
  });
});

describe('4.2 unbillable: the divide method (T9)', () => {
  it('turns 25.00 at 20% burden into 30.00 a payroll hour and 37.50 a billable hour', () => {
    const payroll = loadedPayrollHour(2500n, pct('20'));
    expect(payroll).toBe(3000n);
    expect(loadedBillableHour(payroll, pct('20'))).toBe(3750n);
    expect(loadedBillableHour(payroll, pct('20'))).not.toBe(3600n);
  });
});

describe('4.3 the three overhead recovery methods', () => {
  const costs: JobCosts = {
    fieldPayrollCents: 18000000n,
    equipmentCents: 6000000n,
    materialsCents: 30000000n,
    subsCents: 10000000n,
    rentalsCents: 1000000n,
  };

  it('spreads 370,000.00 over 26,000 field hours at 14.23 an hour', () => {
    const r = overheadRecovery('labor_hours', 37000000n, 26000n, costs, null);
    expect(r).toEqual({
      method: 'labor_hours',
      overheadCents: 37000000n,
      perLaborHourCents: 1423n,
    });
    expect(overheadRecovery('labor_hours', 1n, 0n, costs, null)).toEqual({
      problem: 'no_field_hours',
    });
  });

  it('puts the typed shares on materials, equipment and subs, the rest on labor', () => {
    const shares = { materials: pct('10'), equipment: pct('15'), subs: pct('5') };
    const r = overheadRecovery('split', 37000000n, 26000n, costs, shares);
    if (!('method' in r) || r.method !== 'split') throw new Error('split');
    expect(r.onMaterialsCents).toBe(3000000n);
    expect(r.onEquipmentCents).toBe(900000n);
    expect(r.onSubsCents).toBe(500000n);
    expect(r.remainingForLaborCents).toBe(32600000n);
    // 326,000.00 / 180,000.00 = 181.1%
    expect(ratioPercentText(r.laborPercent)).toBe('181.1');
    expect(
      overheadRecovery('split', 100n, 26000n, costs, { ...shares, materials: pct('50') }),
    ).toEqual({ problem: 'shares_over_overhead' });
  });

  it('spreads one percent over all job costs', () => {
    const r = overheadRecovery('job_costs', 37000000n, 26000n, costs, null);
    if (!('method' in r) || r.method !== 'job_costs') throw new Error('job costs');
    expect(r.jobCostsCents).toBe(65000000n);
    expect(ratioPercentText(r.percent)).toBe('56.9');
    expect(overheadShareFor(r, 'rentals')).toEqual({ n: 0n, d: 1n });
  });
});

describe('4.5 labor sell rate', () => {
  it('builds 25.00, 20% burden, 20% unbillable, 14.23 overhead, 30% into 73.90', () => {
    const recovery = overheadRecovery(
      'labor_hours',
      37000000n,
      26000n,
      {
        fieldPayrollCents: 1n,
        equipmentCents: 0n,
        materialsCents: 0n,
        subsCents: 0n,
        rentalsCents: 0n,
      },
      null,
    );
    if (!('method' in recovery)) throw new Error('recovery');
    expect(laborSellRate(2500n, pct('20'), pct('20'), recovery, pct('30'))).toEqual({
      wageCents: 2500n,
      loadedPayrollCents: 3000n,
      loadedBillableCents: 3750n,
      overheadCents: 1423n,
      breakevenCents: 5173n,
      sellCents: 7390n,
      profitCents: 2217n,
    });
  });
});

describe('4.7 purchased items', () => {
  it('sells a 100.00 cost at 30% for 142.86 when overhead is on labor hours', () => {
    expect(itemSell(10000n, { n: 0n, d: 1n }, pct('30'))).toEqual({
      costCents: 10000n,
      overheadCents: 0n,
      breakevenCents: 10000n,
      sellCents: 14286n,
      profitCents: 4286n,
    });
  });

  it('adds the type overhead first when a method puts overhead on materials', () => {
    // 100.00 x 1.10 = 110.00 breakeven; 110.00 / 0.70 = 157.142..., so 157.14.
    expect(itemSell(10000n, pct('10'), pct('30'))?.sellCents).toBe(15714n);
  });
});

describe('4.8 forecast plan', () => {
  it('reproduces the revenue per man hour example: 1,464,000.00 / (23,750 x 0.9) = 68.49', () => {
    const plan = forecastPlan({
      revenueCents: 146400000n,
      costs: {
        fieldPayrollCents: 50000000n,
        equipmentCents: 10000000n,
        materialsCents: 30000000n,
        subsCents: 5000000n,
        rentalsCents: 1000000n,
      },
      overheadCents: 37000000n,
      fieldHours: 23750n,
      unbillable: pct('10'),
    });
    expect(plan.revenuePerManHourCents).toBe(6849n);
    expect(plan.jobCostsCents).toBe(96000000n);
    expect(plan.grossProfitCents).toBe(50400000n);
    expect(plan.netProfitCents).toBe(13400000n);
    expect(ratioPercentText(plan.netMargin as Ratio)).toBe('9.2');
    expect(plan.billableHoursTenths).toBe(213750n);
    expect(plan.throughputCents).toBe(110400000n);
  });

  it('has no revenue per hour without unbillable, and no margin without revenue', () => {
    const plan = forecastPlan({
      revenueCents: 0n,
      costs: {
        fieldPayrollCents: 0n,
        equipmentCents: 0n,
        materialsCents: 0n,
        subsCents: 0n,
        rentalsCents: 0n,
      },
      overheadCents: 0n,
      fieldHours: 100n,
      unbillable: null,
    });
    expect(plan.netMargin).toBeNull();
    expect(plan.revenuePerManHourCents).toBeNull();
  });
});

describe('4.6 equipment recovery and rates', () => {
  const none = { n: 0n, d: 1n };
  const base = {
    quantity: 1,
    replacementCostCents: null,
    resaleCents: 0n,
    lifeYears: null,
    inflation: none,
    monthlyPaymentCents: null,
    monthsInUse: null,
    customAnnualCents: null,
    memberAnnualCents: [],
  };

  it('owned: (60,000.00 - 10,000.00) / 5 + 60,000.00 x 2% = 11,200.00, paid off or not', () => {
    expect(
      annualRecoveryPerUnit({
        ...base,
        calculator: 'owned',
        replacementCostCents: 6000000n,
        resaleCents: 1000000n,
        lifeYears: 5,
        inflation: pct('2'),
      }),
    ).toBe(1120000n);
    expect(
      annualRecoveryPerUnit({ ...base, calculator: 'owned', replacementCostCents: 1n }),
    ).toBeNull();
  });

  it('leased is payment x months, a group sums its members, custom is typed', () => {
    expect(
      annualRecoveryPerUnit({
        ...base,
        calculator: 'leased',
        monthlyPaymentCents: 150000n,
        monthsInUse: 10,
      }),
    ).toBe(1500000n);
    expect(
      annualRecoveryPerUnit({ ...base, calculator: 'group', memberAnnualCents: [100000n, 25050n] }),
    ).toBe(125050n);
    expect(annualRecoveryPerUnit({ ...base, calculator: 'custom', customAnnualCents: 99n })).toBe(
      99n,
    );
  });

  it('13,000.00 a year over 1,000 billable hours is 13.00 an hour, 104.00 a day, sells at 18.57', () => {
    const op = { maintenanceCents: 180000n, insuranceCents: 0n, licenseCents: 0n, fuelCents: 0n };
    const r = equipmentRate(1120000n, 1, op, 1000, 8, { n: 0n, d: 1n }, pct('30'));
    expect(r).toEqual({
      annualRecoveryCents: 1120000n,
      annualOwningOperatingCents: 1300000n,
      costPerHourCents: 1300n,
      costPerDayCents: 10400n,
      breakevenPerHourCents: 1300n,
      sellPerHourCents: 1857n,
      sellPerDayCents: 14857n,
    });
    // With 15% overhead on equipment: 13.00 x 1.15 = 14.95; / 0.70 = 21.357..., so 21.36.
    expect(equipmentRate(1120000n, 1, op, 1000, 8, pct('15'), pct('30')).sellPerHourCents).toBe(
      2136n,
    );
    // No billable hours: no rate, never zero.
    expect(equipmentRate(1120000n, 1, op, null, 8, none, pct('30')).costPerHourCents).toBeNull();
  });
});
