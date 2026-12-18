import { describe, expect, it } from 'vitest';
import { driftFromBooks, driftRanges, type BooksPeriod } from '../../src/business/drift';
import { LIVE_LIMITS, type BudgetLiveSettings } from '../../src/business/rows';
import type { BookAccount } from '../../src/business/from-books';

// The build spec's worked example (business drift, recent pace): a review on April 10 looks
// back over Jan to Mar and ahead over Apr to Jun. A line spent $9,000 over Jan to Mar and
// its annual plan is $28,000, so the year comes to 9,000 + 3,000 x 3 + 28,000 x 6 / 12 =
// $32,000; with the look ahead set to the rest of the year it is 9,000 + 3,000 x 9 = $36,000.

const acct = (accountId: string, name: string, type: string, netCents: bigint): BookAccount => ({
  accountId,
  number: accountId,
  name,
  type,
  subtype: null,
  netCents,
});

const books = (monthsWithPostings: number): BooksPeriod => ({
  monthsWithPostings,
  accounts: [
    acct('4000', 'Sales', 'income', -30000000n),
    acct('6100', 'Office rent', 'expense', 900000n),
  ],
});

const live = (forwardMonths: number | null): BudgetLiveSettings => ({
  liveOn: true,
  frequency: 'monthly',
  runDay: 10,
  emailOwners: false,
  forecastMethod: 'trailing',
  trailingMonths: 3,
  forwardMonths,
  limits: LIVE_LIMITS,
  turnedOnBy: null,
  updatedAt: null,
});

function run(forwardMonths: number | null) {
  const settings = live(forwardMonths);
  const ranges = driftRanges(2027, '2027-04-10', settings)!;
  expect(ranges.lookBack).toEqual({ from: '2027-01-01', to: '2027-03-31' });
  return driftFromBooks({
    ranges,
    live: settings,
    ytd: books(3),
    priorSame: { accounts: [], monthsWithPostings: 0 },
    priorFull: { accounts: [], monthsWithPostings: 0 },
    lookBack: books(3),
    planSalesCents: 120000000n,
    overheadLines: [{ id: 'rent', name: 'Office rent', plannedCents: 2800000n, accountIds: ['6100'] }],
  });
}

describe('spec worked example: recent pace', () => {
  it('raises the line to $32,000 with a three month look ahead', () => {
    const v = run(3);
    expect(v.basis).toBe('trailing');
    expect(v.suggestions.map((s) => [s.kind, s.lineId, s.fromCents, s.toCents])).toEqual([
      ['overhead_line', 'rent', 2800000n, 3200000n],
    ]);
  });

  it('comes to $36,000 with the look ahead set to the rest of the year', () => {
    const v = run(null);
    expect(v.suggestions.map((s) => s.toCents)).toEqual([3600000n]);
  });
});

describe('business drift is pure', () => {
  it('returns identical findings for identical inputs and does not change its input', () => {
    const settings = live(3);
    const ranges = driftRanges(2027, '2027-04-10', settings)!;
    const input = {
      ranges,
      live: settings,
      ytd: books(3),
      priorSame: { accounts: [], monthsWithPostings: 0 },
      priorFull: { accounts: [], monthsWithPostings: 0 },
      lookBack: books(3),
      planSalesCents: 120000000n,
      overheadLines: [{ id: 'rent', name: 'Office rent', plannedCents: 2800000n, accountIds: ['6100'] }],
    };
    const snapshot = structuredClone(input);
    const a = driftFromBooks(input);
    const b = driftFromBooks(input);
    expect(b).toEqual(a);
    expect(input).toEqual(snapshot);
  });
});
