import { describe, expect, it } from 'vitest';
import { overheadRecovery, percentRatio, type JobCosts } from '../../src/business/formulas';
import { splitCents } from '../../src/business/shared';

// The pure cases of the Werks shared budget test (budget-shared.test.ts). The cases there
// that run against Postgres move with the database layer.

const NO_COSTS: JobCosts = {
  fieldPayrollCents: 0n,
  equipmentCents: 0n,
  materialsCents: 0n,
  subsCents: 0n,
  rentalsCents: 0n,
};

describe('the three later budget to estimate methods', () => {
  it('reads overhead as a share of sales: sell is cost over (1 - overhead % - margin)', () => {
    // Overhead of 200,000.00 on 1,000,000.00 of sales is 20%; with a 30% target, a 100.00
    // cost sells at 100.00 / 0.50 = 200.00, so the percent on cost is 20 / 50 = 40%.
    const r = overheadRecovery('percent_of_sales', 20000000n, 0n, NO_COSTS, null, {
      revenueCents: 100000000n,
      targetMargin: percentRatio('30'),
      markup: null,
      grossMargin: null,
    });
    expect('problem' in r).toBe(false);
    if ('problem' in r || r.method !== 'percent_of_sales') return;
    expect(r.percent.n * 100n).toBe(r.percent.d * 40n);
    expect(
      overheadRecovery('percent_of_sales', 80000000n, 0n, NO_COSTS, null, {
        revenueCents: 100000000n,
        targetMargin: percentRatio('30'),
        markup: null,
        grossMargin: null,
      }),
    ).toEqual({ problem: 'sales_share_too_high' });
  });
});

describe('shared costs across the LLCs', () => {
  it('splits whole cents that always add back to the amount', () => {
    const split = splitCents(10000n, [
      { businessId: 'a', weight: 1n },
      { businessId: 'b', weight: 1n },
      { businessId: 'c', weight: 1n },
    ]);
    expect([...split.values()]).toEqual([3334n, 3333n, 3333n]);
    expect(splitCents(10000n, [{ businessId: 'a', weight: 0n }]).size).toBe(0);
  });
});
