import { describe, expect, it } from 'vitest';
import { EXAMPLE_JOBS, exampleFacts, examplePrice } from '../../src/business/method-examples';
import { RECOVERY_METHODS } from '../../src/business/formulas';

// Step 9 explanations (Help me choose): the made up examples are priced by the budget math
// itself. These pins catch a change to the math that would make the words on screen wrong.

const job = (key: 'labor' | 'materials') => {
  const j = EXAMPLE_JOBS.find((x) => x.key === key);
  if (!j) throw new Error(key);
  return j;
};

describe('budget method examples', () => {
  it('works out the per method figures the explanations quote', () => {
    expect(exampleFacts()).toEqual({
      perHourCents: 2500n,
      splitOnLaborPercent: '55.0',
      splitLeftForLaborCents: 13200000n,
      splitPerHourCents: 2200n,
      jobCostsCents: 60000000n,
      jobCostsPercent: '25.0',
      salesSharePercent: '16.7',
      salesOnCostPercent: '22.7',
    });
  });

  it('prices both jobs every way', () => {
    const price = (m: (typeof RECOVERY_METHODS)[number], k: 'labor' | 'materials') =>
      examplePrice(m, job(k)).priceCents;
    expect(RECOVERY_METHODS.map((m) => [price(m, 'labor'), price(m, 'materials')])).toEqual([
      [166662n, 611106n],
      [161114n, 627780n],
      [138898n, 694454n],
      [136354n, 681806n],
      [150000n, 750000n],
      [153850n, 769233n],
    ]);
  });

  it('puts more overhead on the crew day under labor hours and more on the install under job costs', () => {
    const lh = examplePrice('labor_hours', job('labor'));
    const jc = examplePrice('job_costs', job('labor'));
    expect(lh.overheadCents).toBe(50000n);
    expect(jc.overheadCents).toBe(25000n);
    expect(examplePrice('job_costs', job('materials')).overheadCents).toBe(125000n);
    expect(lh.costCents).toBe(100000n);
    expect(examplePrice('markup_on_cost', job('labor')).profitCents).toBeNull();
  });
});
