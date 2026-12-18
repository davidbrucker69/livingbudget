import { describe, expect, it } from 'vitest';
import { formatMoney } from '../../src/business/money-format';
import {
  allocate,
  bucketOf,
  checkup,
  DRIFT_LIMITS,
  driftOf,
  fillPlanOf,
  forecastWindow,
  forecastYear,
  grown,
  lastTwelveMonths,
  lastYearOf,
  monthsDoneIn,
  type BookAccount,
  type CheckPlan,
} from '../../src/business/from-books';

// A company budget from last year's books, pure: where each account counts, the fill, the
// checkup and the living budget's forecast. Made up figures only.

const acct = (id: string, type: string, name: string, net: bigint): BookAccount => ({
  accountId: id,
  number: id,
  name,
  type,
  subtype: null,
  netCents: net,
});

const BOOKS: BookAccount[] = [
  acct('4000', 'income', 'Lawn Income', -12_000_000n),
  acct('5000', 'cost_of_goods_sold', 'Materials', 2_400_000n),
  acct('5100', 'cost_of_goods_sold', 'Subcontractors', 600_000n),
  acct('5200', 'cost_of_goods_sold', 'Field Labor', 3_600_000n),
  acct('5300', 'cost_of_goods_sold', 'Fuel', 300_000n),
  acct('6100', 'expense', 'Insurance', 600_000n),
  acct('6200', 'expense', 'Rent', 1_200_000n),
  acct('6300', 'expense', 'Office Wages', 1_800_000n),
  acct('6400', 'expense', 'Officer Compensation', 2_400_000n),
  acct('6500', 'expense', 'Payroll Taxes', 200_000n),
  acct('7000', 'other_income', 'Interest Income', -5_000n),
  acct('8100', 'other_expense', 'Federal Income Tax', 90_000n),
];

describe('where a books account counts', () => {
  it('reads type first, then the name', () => {
    expect(BOOKS.map((a) => bucketOf(a))).toEqual([
      'sales',
      'materials',
      'subs',
      'field_labor',
      'job_equipment',
      'overhead_expense',
      'overhead_expense',
      'overhead_wage',
      'owner_pay',
      'overhead_expense',
      'skip',
      'skip',
    ]);
  });

  it('adds up last year in budget terms and says what it left out', () => {
    const y = lastYearOf(BOOKS);
    expect(y.sales).toBe(12_000_000n);
    expect(y.jobCosts).toBe(6_900_000n);
    expect(y.overhead).toBe(6_200_000n);
    expect(y.netProfit).toBe(-1_100_000n);
    expect(y.skipped.map((s) => s.name)).toEqual(['Interest Income', 'Federal Income Tax']);
  });
});

describe('dates and money', () => {
  it('takes the last 12 full months', () => {
    expect(lastTwelveMonths('2027-03-15')).toEqual({ from: '2026-03-01', to: '2027-02-28' });
    expect(lastTwelveMonths('2027-01-02')).toEqual({ from: '2026-01-01', to: '2026-12-31' });
    expect(monthsDoneIn(2027, '2027-03-15')).toBe(2);
    expect(monthsDoneIn(2027, '2026-12-01')).toBe(0);
  });

  it('splits without losing a cent and grows half up', () => {
    expect(allocate(1000n, [1n, 1n, 1n])).toEqual([333n, 333n, 334n]);
    expect(allocate(1000n, [0n, 0n])).toEqual([1000n, 0n]);
    expect(grown(10_000n, { n: 500n, d: 10_000n })).toBe(10_500n);
    expect(grown(10_000n, { n: -1000n, d: 10_000n })).toBe(9_000n);
  });

  it("forecasts on last year's pattern, else at this year's pace", () => {
    expect(forecastYear(3_000n, 2_000n, 12_000n, 2)).toBe(18_000n);
    expect(forecastYear(3_000n, null, null, 2)).toBe(18_000n);
    expect(forecastYear(3_000n, null, null, 3)).toBe(12_000n);
  });
});

describe('the fill', () => {
  it('puts sales on the planned split, matches lines by map or name, and maps job costs', () => {
    const plan = fillPlanOf({
      last: lastYearOf(BOOKS),
      divisions: [
        { id: 'd1', name: 'Mowing', active: true, forecastSalesCents: '300' },
        { id: 'd2', name: 'Landscape', active: true, forecastSalesCents: '100' },
      ],
      overhead: [
        {
          id: 'o1',
          kind: 'wage',
          name: 'Owner pay',
          ownerPay: true,
          active: true,
          amountCents: '0',
        },
        {
          id: 'o2',
          kind: 'expense',
          name: 'Insurance and bonds',
          ownerPay: false,
          active: true,
          amountCents: '500000',
        },
        {
          id: 'o3',
          kind: 'expense',
          name: 'rent',
          ownerPay: false,
          active: true,
          amountCents: '1000000',
        },
      ],
      maps: [{ target: 'overhead_line', targetId: 'o2', accountId: '6100' }],
      growth: null,
    });
    expect(plan.divisions.map((d) => d.forecastSalesCents)).toEqual([9_000_000n, 3_000_000n]);
    expect(plan.overhead.map((o) => [o.lineId, o.name, o.amountCents])).toEqual([
      ['o2', 'Insurance and bonds', 600_000n],
      ['o3', 'rent', 1_200_000n],
      [null, 'Office Wages', 1_800_000n],
      [null, 'Payroll Taxes', 200_000n],
    ]);
    expect(plan.ownerPay).toEqual({ lineId: 'o1', amountCents: 2_400_000n, accountIds: ['6400'] });
    expect(plan.maps.map((m) => m.target)).toEqual(['materials', 'subs', 'job_equipment']);
    expect(plan.fieldLaborCents).toBe(3_600_000n);
  });
});

const PLAN: CheckPlan = {
  revenueCents: 18_000_000n,
  fieldPayrollCents: 2_000_000n,
  materialsCents: 1_000_000n,
  subsCents: 0n,
  jobCostsCents: 3_000_000n,
  overheadCents: 4_000_000n,
  netProfitCents: 11_000_000n,
  ownerPayCents: 0n,
  unbillablePercent: { n: 3000n, d: 10_000n },
  fieldHours: 10_000n,
  targetMargin: { n: 1500n, d: 10_000n },
  belowTarget: false,
  shortCents: null,
  activeDivisions: 2,
  divisionsWithSales: 1,
  overheadLines: [{ id: 'o3', name: 'Rent', plannedCents: 600_000n, accountIds: ['6200'] }],
};

describe('the checkup', () => {
  it('names what is off against last year, with the step that fixes it', () => {
    const items = checkup(PLAN, lastYearOf(BOOKS), 12);
    const keys = items.map((i) => i.key);
    for (const k of [
      'sales_jump',
      'last_margin',
      'overhead_low',
      'lines_under',
      'costs_missing',
      'materials_low',
      'labor_low',
      'gross_optimistic',
      'biggest_overhead',
      'owner_pay',
      'unbillable',
      'one_division',
    ]) {
      expect(keys).toContain(k);
    }
    expect(items.find((i) => i.key === 'sales_jump')?.title).toBe(
      'Planned sales are up 50.0% on last year',
    );
    expect(items.find((i) => i.key === 'lines_under')?.text).toContain(
      `Rent: planned ${formatMoney(600_000)}, spent ${formatMoney(1_200_000)}`,
    );
    expect(keys).not.toContain('all_good');
  });

  it('asks for the books when there are none', () => {
    expect(checkup(PLAN, null, 0)[0]?.key).toBe('no_books');
  });
});

describe('the living budget', () => {
  it('suggests sales, a line heading over and a cost no line holds', () => {
    const ytd = lastYearOf([
      acct('4000', 'income', 'Lawn Income', -3_000_000n),
      acct('6100', 'expense', 'Insurance', 240_000n),
      acct('6600', 'expense', 'Software', 60_000n),
    ]);
    const priorSame = lastYearOf([
      acct('4000', 'income', 'Lawn Income', -2_000_000n),
      acct('6100', 'expense', 'Insurance', 100_000n),
    ]);
    const priorFull = lastYearOf([
      acct('4000', 'income', 'Lawn Income', -12_000_000n),
      acct('6100', 'expense', 'Insurance', 600_000n),
    ]);
    const v = driftOf({
      monthsDone: 2,
      ytd,
      priorSame,
      priorFull,
      planSalesCents: 13_000_000n,
      overheadLines: [
        { id: 'o2', name: 'Insurance', plannedCents: 700_000n, accountIds: ['6100'] },
      ],
    });
    expect(v.basis).toBe('last_year_pattern');
    expect(v.salesForecastCents).toBe(18_000_000n);
    expect(v.suggestions.map((s) => [s.key, s.fromCents, s.toCents])).toEqual([
      ['sales', 13_000_000n, 18_000_000n],
      ['line:o2', 700_000n, 1_440_000n],
      ['new:6600', 0n, 360_000n],
    ]);
  });

  it('suggests nothing before two full months', () => {
    const v = driftOf({
      monthsDone: 1,
      ytd: lastYearOf([acct('4000', 'income', 'Lawn Income', -3_000_000n)]),
      priorSame: null,
      priorFull: null,
      planSalesCents: 1n,
      overheadLines: [],
    });
    expect(v.suggestions).toEqual([]);
  });
});

describe('the living budget on a picked window', () => {
  // David, 12/15/2026: "It should use a user-defined trailing timeline to calculate the next
  // user future defined timeline"; "Moves more than a user defined percentage."
  it('carries the look back pace through the months ahead, then the plan', () => {
    // 3 months done; 2,000 a month in the look back; 6 months ahead, then 3 at the plan's 1,000.
    expect(forecastWindow(3_000n, 6_000n, 3, 6, 12_000n, 3)).toBe(18_000n);
    // The rest of the year: all 9 months at the pace.
    expect(forecastWindow(3_000n, 6_000n, 3, 9, 12_000n, 3)).toBe(21_000n);
    // Never past the year end, and nothing left in December's review of a whole year.
    expect(forecastWindow(3_000n, 6_000n, 3, 12, 12_000n, 3)).toBe(21_000n);
    expect(forecastWindow(12_000n, 6_000n, 3, 6, 12_000n, 12)).toBe(12_000n);
  });

  const ytd = lastYearOf([
    acct('4000', 'income', 'Lawn Income', -3_000_000n),
    acct('6100', 'expense', 'Insurance', 300_000n),
  ]);
  const lookBack = lastYearOf([
    acct('4000', 'income', 'Lawn Income', -4_500_000n),
    acct('6100', 'expense', 'Insurance', 300_000n),
    acct('6600', 'expense', 'Software', 90_000n),
  ]);
  const base = {
    monthsDone: 3,
    ytd,
    priorSame: null,
    priorFull: null,
    planSalesCents: 12_000_000n,
    overheadLines: [
      { id: 'o2', name: 'Insurance', plannedCents: 1_200_000n, accountIds: ['6100'] },
    ],
  };
  const window = (ahead: number, restOfYear: boolean, lookBackMonths = 3, pickedBack = 3) => ({
    lookBack,
    lookBackMonths,
    pickedBack,
    ahead,
    restOfYear,
  });

  it('forecasts the year from the window and says which window', () => {
    const v = driftOf({ ...base, window: window(12, true) });
    expect(v.basis).toBe('trailing');
    expect(v.window).toEqual({ back: 3, ahead: 9, restOfYear: true });
    // 30,000 so far plus 15,000 a month for 9 months.
    expect(v.salesForecastCents).toBe(16_500_000n);
    expect(v.suggestions.map((s) => [s.key, s.fromCents, s.toCents])).toEqual([
      ['sales', 12_000_000n, 16_500_000n],
      ['new:6600', 0n, 270_000n],
    ]);
    expect(v.suggestions[0]?.text).toContain(
      'at the pace of the last 3 months through the rest of the year',
    );
  });

  it('keeps the plan for the months after the look ahead', () => {
    const v = driftOf({ ...base, window: window(3, false) });
    expect(v.window).toEqual({ back: 3, ahead: 3, restOfYear: false });
    // 30,000 + 3 months at 15,000 + 6 months of the 120,000 plan.
    expect(v.salesForecastCents).toBe(13_500_000n);
    expect(v.suggestions[0]?.text).toContain(
      'through the next 3 months, then the plan for the 6 months after',
    );
  });

  it('divides by the months that have postings and says so', () => {
    const v = driftOf({ ...base, window: window(12, true, 3, 6) });
    expect(v.salesForecastCents).toBe(16_500_000n);
    expect(v.suggestions[0]?.text).toContain('the last 3 months in the books (you picked 6)');
  });

  it("follows the company's limits", () => {
    const higher = { ...DRIFT_LIMITS, salesPct: 50, newLineMinCents: 300_000n };
    expect(driftOf({ ...base, window: window(12, true), limits: higher }).suggestions).toEqual([]);
    const later = { ...DRIFT_LIMITS, minMonths: 4 };
    expect(driftOf({ ...base, window: window(12, true), limits: later }).suggestions).toEqual([]);
    // The pattern forecast takes the same limits.
    const smaller = { ...DRIFT_LIMITS, salesMinCents: 100_000_000n };
    expect(driftOf({ ...base, ytd: lookBack }).suggestions.map((s) => s.key)).toContain('sales');
    expect(
      driftOf({ ...base, ytd: lookBack, limits: smaller }).suggestions.map((s) => s.key),
    ).not.toContain('sales');
  });
});
