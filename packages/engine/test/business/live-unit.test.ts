import { describe, expect, it } from 'vitest';
import {
  duePeriod,
  isoWeekOf,
  keepWords,
  nextRunOn,
  liveSchedule,
  notDeclined,
  readAiReview,
  reviewMail,
} from '../../src/business/live-review';
import type { Suggestion } from '../../src/business/from-books';
import { formatMoney } from '../../src/business/money-format';

// LIVE BUDGET (0276): the schedule, the declined rule and the reading of the AI's reply, with
// no database. Made up figures only.

const sug = (key: string, toCents: bigint): Suggestion => ({
  key,
  kind: 'overhead_line',
  title: 'Made up',
  text: 'Made up',
  fromCents: 0n,
  toCents,
  lineId: null,
  lineKind: null,
  name: null,
  accountIds: [],
});

describe('live budget schedule', () => {
  it('names the ISO week', () => {
    expect(isoWeekOf('2027-01-01')).toBe('2026-W53');
    expect(isoWeekOf('2027-01-04')).toBe('2027-W01');
    expect(isoWeekOf('2027-03-15')).toBe('2027-W11');
  });

  it('is due on or after the run day of each period', () => {
    const monthly = { liveOn: true, frequency: 'monthly' as const, runDay: 10 };
    expect(duePeriod(monthly, '2027-03-09')).toBeNull();
    expect(duePeriod(monthly, '2027-03-10')).toBe('2027-03');
    expect(duePeriod(monthly, '2027-03-31')).toBe('2027-03');
    const weekly = { liveOn: true, frequency: 'weekly' as const, runDay: 3 };
    expect(duePeriod(weekly, '2027-03-15')).toBeNull();
    expect(duePeriod(weekly, '2027-03-17')).toBe('2027-W11');
    const quarterly = { liveOn: true, frequency: 'quarterly' as const, runDay: 5 };
    expect(duePeriod(quarterly, '2027-04-04')).toBeNull();
    expect(duePeriod(quarterly, '2027-04-05')).toBe('2027-Q2');
    expect(duePeriod(quarterly, '2027-05-01')).toBe('2027-Q2');
    expect(duePeriod({ ...monthly, liveOn: false }, '2027-03-20')).toBeNull();
  });

  it('says when the next review runs', () => {
    const monthly = { liveOn: true, frequency: 'monthly' as const, runDay: 10 };
    expect(nextRunOn(monthly, '2027-03-05', false)).toBe('2027-03-10');
    expect(nextRunOn(monthly, '2027-03-15', false)).toBe('2027-03-15');
    expect(nextRunOn(monthly, '2027-03-15', true)).toBe('2027-04-10');
    expect(nextRunOn(monthly, '2027-12-15', true)).toBe('2028-01-10');
    const quarterly = { liveOn: true, frequency: 'quarterly' as const, runDay: 10 };
    expect(nextRunOn(quarterly, '2027-05-15', true)).toBe('2027-07-10');
    const weekly = { liveOn: true, frequency: 'weekly' as const, runDay: 1 };
    expect(nextRunOn(weekly, '2027-03-17', true)).toBe('2027-03-22');
    expect(nextRunOn(weekly, '2027-03-15', true)).toBe('2027-03-22');
    expect(nextRunOn(weekly, '2027-03-15', false)).toBe('2027-03-15');
    expect(nextRunOn({ ...weekly, liveOn: false }, '2027-03-15', false)).toBeNull();
  });
});

describe('live budget schedule', () => {
  const monthly1 = { liveOn: true, frequency: 'monthly' as const, runDay: 1 };

  it('waits for next year when only next year has an Active budget', () => {
    expect(liveSchedule(monthly1, '2026-12-16', false, [2027], 2)).toEqual({
      nextRunOn: '2027-01-01',
      startsYear: 2027,
      proposalsFrom: '2027-03-01',
    });
  });

  it('sets nothing when no year has an Active budget, or live is off', () => {
    const none = { nextRunOn: null, startsYear: null, proposalsFrom: null };
    expect(liveSchedule(monthly1, '2026-12-16', false, [], 2)).toEqual(none);
    expect(liveSchedule(monthly1, '2026-12-16', false, [2025], 2)).toEqual(none);
    expect(liveSchedule({ ...monthly1, liveOn: false }, '2026-12-16', false, [2027], 2)).toEqual(
      none,
    );
  });

  it('names the first run that can propose only while it is still ahead', () => {
    expect(liveSchedule(monthly1, '2027-01-15', true, [2027], 2)).toMatchObject({
      nextRunOn: '2027-02-01',
      startsYear: null,
      proposalsFrom: '2027-03-01',
    });
    expect(liveSchedule(monthly1, '2027-03-15', true, [2027], 2).proposalsFrom).toBeNull();
  });

  it('skips a quarter whose run came before enough months were in', () => {
    const quarterly = { liveOn: true, frequency: 'quarterly' as const, runDay: 10 };
    expect(liveSchedule(quarterly, '2026-12-16', false, [2027], 2)).toMatchObject({
      nextRunOn: '2027-01-10',
      proposalsFrom: '2027-04-10',
    });
    const weekly = { liveOn: true, frequency: 'weekly' as const, runDay: 1 };
    expect(liveSchedule(weekly, '2026-12-16', false, [2027], 2)).toMatchObject({
      nextRunOn: '2027-01-01',
      proposalsFrom: '2027-03-01',
    });
  });
});

describe('live budget proposals', () => {
  it('does not propose a declined change again until it moves by more than a tenth', () => {
    const declined = new Map([['line:a', 100_000n]]);
    expect(notDeclined([sug('line:a', 105_000n)], declined)).toHaveLength(0);
    expect(notDeclined([sug('line:a', 111_000n)], declined)).toHaveLength(1);
    expect(notDeclined([sug('line:b', 105_000n)], declined)).toHaveLength(1);
    // The company's own percent (0278): 25 holds a move of a fifth back.
    expect(notDeclined([sug('line:a', 120_000n)], declined, 25)).toHaveLength(0);
    expect(notDeclined([sug('line:a', 130_000n)], declined, 25)).toHaveLength(1);
  });

  it('keeps the AI words only when their amounts are among the findings', () => {
    const known = formatMoney(100_000n);
    const allowed = new Set([known.replace(/\.00$/, '')]);
    expect(keepWords(`About ${known} a year.`, allowed, 200)).toBe(`About ${known} a year.`);
    expect(keepWords(`About ${known.replace(/\.00$/, '')}, a year.`, allowed, 200)).not.toBeNull();
    expect(keepWords(`About ${formatMoney(200_000n)} a year.`, allowed, 200)).toBeNull();
    expect(keepWords(42, allowed, 200)).toBeNull();
    const review = readAiReview(
      'Here it is: {"summary": "On track.", "items": [{"key": "sales", "why": "Fine.", "hold": true}, {"key": "x", "why": "No."}]}',
      new Set(['sales']),
      allowed,
    );
    expect(review?.summary).toBe('On track.');
    expect([...(review?.items.keys() ?? [])]).toEqual(['sales']);
    expect(review?.items.get('sales')).toEqual({ why: 'Fine.', hold: true });
    expect(readAiReview('not json', new Set(), allowed)).toBeNull();
  });

  it('writes the owner email in plain words', () => {
    const m = reviewMail({
      firstName: 'Made',
      businessName: 'Made Up LLC',
      budgetName: 'Made up budget',
      proposals: 2,
      link: ['made', 'up', 'link'].join('/'),
    });
    expect(m.subject).toBe('Budget review: 2 adjustments to look at for Made Up LLC');
    expect(m.text).toContain('estimates already sent keep their prices');
  });
});
