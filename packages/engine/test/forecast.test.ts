import { describe, expect, it } from "vitest";
import { realityCheck, runForecast, runPayoff, type ForecastInput } from "../src/index.js";

const flat = (c: bigint, n = 13) => Array.from({ length: n }, () => c);
const empty: ForecastInput = { today: "2027-01-01", months: 2, startCashCents: 100_000n, income: [], spending: [], savings: [], debts: [], payoff: null, changes: [] };

describe("forecast", () => {
  it("keeps cash still with nothing planned", () => {
    const rows = runForecast(empty);
    expect(rows.map((r) => [r.month, r.endCashCents, r.partial])).toEqual([["2027-01", 100_000n, false], ["2027-02", 100_000n, false], ["2027-03", 100_000n, false]]);
  });

  it("uses real paydays and due dates, and names the bill that runs cash short", () => {
    const rows = runForecast({
      ...empty,
      startCashCents: 50_000n,
      income: [{ name: "Pay", plannedCents: flat(216_667n), dated: [{ name: "Pay", amountCents: 100_000n, monthlyCents: 216_667n, frequency: "biweekly", startsOn: "2027-01-08" }] }],
      spending: [{ name: "Rent", plannedCents: flat(120_000n), dated: [{ name: "Rent", amountCents: 120_000n, monthlyCents: 120_000n, frequency: "monthly", startsOn: "2027-01-05" }] }],
    });
    expect(rows[0]).toMatchObject({ incomeCents: 200_000n, billsCents: 120_000n, spendingCents: 0n, lowCents: -70_000n, lowOn: "2027-01-05", short: { on: "2027-01-05", because: "Rent" }, endCashCents: 130_000n });
    expect(rows[1]!.short).toBeNull();
    // Every 2 weeks from Jan 8 gives Mar 5 and 19: real paydays, not the monthly average.
    expect(rows[2]!.incomeCents).toBe(200_000n);
  });

  it("does not also spread pay or a bill over the month before its next date", () => {
    const rows = runForecast({
      ...empty,
      today: "2027-01-25",
      income: [{ name: "Pay", plannedCents: flat(390_000n), dated: [{ name: "Pay", amountCents: 180_000n, monthlyCents: 390_000n, frequency: "biweekly", startsOn: "2027-02-05" }] }],
      spending: [{ name: "Rent", plannedCents: flat(145_000n), dated: [{ name: "Rent", amountCents: 145_000n, monthlyCents: 145_000n, frequency: "monthly", startsOn: "2027-02-01" }] }],
    });
    expect(rows[0]).toMatchObject({ incomeCents: 0n, billsCents: 0n, spendingCents: 0n, endCashCents: 100_000n });
  });

  it("counts only the days left of this month, and the even amounts add up exactly in a full one", () => {
    const rows = runForecast({ ...empty, today: "2027-01-22", spending: [{ name: "Food", plannedCents: flat(31_001n), dated: [] }] });
    expect(rows[0]).toMatchObject({ partial: true, spendingCents: 10_001n }); // days 22 to 31, remainder included
    expect(rows[1]!.spendingCents).toBe(31_001n);
    expect(rows[1]!.endCashCents).toBe(100_000n - 10_001n - 31_001n);
  });

  it("follows the payoff from next month and stops when it is done", () => {
    const debt = { id: "a", name: "Card", balanceCents: 15_000n, rateMilliPct: 0, minimumCents: 5_000n };
    const payoff = runPayoff({ debts: [debt], order: "smallest", extraCents: 2_500n, startMonth: "2027-02" });
    const rows = runForecast({ ...empty, today: "2027-01-10", months: 3, debts: [{ ...debt, dueOn: "2027-01-31" }], payoff });
    expect(rows.map((r) => [r.debtCents, r.debtLeftCents])).toEqual([[5_000n, 15_000n], [7_500n, 7_500n], [7_500n, 0n], [0n, 0n]]);
  });

  it("stops saving at the goal and applies dated changes", () => {
    const rows = runForecast({
      ...empty,
      months: 3,
      savings: [{ name: "Trip", plannedCents: flat(10_000n), remainingCents: 15_000n }],
      changes: [
        { name: "Move", amountCents: -40_000n, startsOn: "2027-02-10", endsOn: null, once: true },
        { name: "Raise", amountCents: 9_000n, startsOn: "2027-03-01", endsOn: null, once: false },
      ],
    });
    expect(rows.map((r) => r.savingsCents)).toEqual([0n, 10_000n, 5_000n, 0n]);
    expect(rows.map((r) => r.changesCents)).toEqual([0n, -40_000n, 9_000n, 9_000n]);
    expect(rows[3]!.savedCents).toBe(15_000n);
    expect(rows[3]!.endCashCents).toBe(100_000n - 15_000n - 40_000n + 18_000n);
  });
});

describe("reality check", () => {
  const base = {
    incomeCents: 400_000n,
    billsCents: 200_000n,
    debtMinimumsCents: 20_000n,
    spending: [{ id: "food", amountCents: 80_000n, flexible: false }, { id: "dining", amountCents: 40_000n, flexible: true }],
    personalCents: 10_000n,
    goals: [{ id: "fund", remainingCents: 300_000n, monthsLeft: 6 }],
    extraDebtCents: 10_000n,
  };
  it("fits when the goals are covered", () => {
    expect(realityCheck(base)).toMatchObject({ leftBeforeGoalsCents: 50_000n, goalsCents: 50_000n, leftCents: -10_000n, fits: false });
    expect(realityCheck({ ...base, extraDebtCents: 0n })).toMatchObject({ leftCents: 0n, fits: true, trims: [], trimsCover: false });
  });
  it("offers a later date, a smaller target, less extra or a trim, and never the guilt-free money", () => {
    const r = realityCheck(base);
    // $400.00 a month fits: 8 months, or $2,400.00 by the same date.
    expect(r.options).toEqual([{ id: "fund", monthlyCents: 50_000n, laterMonths: 8, smallerRemainingCents: 240_000n }]);
    expect(r.extraThatFitsCents).toBe(0n);
    // Dining gives at most 20%: $80.00 of the $100.00.
    expect(r.trims).toEqual([{ id: "dining", fromCents: 40_000n, toCents: 32_000n }]);
    expect(r.trimsCover).toBe(false);
  });
  it("offers nothing for a goal when there is no room at all", () => {
    expect(realityCheck({ ...base, incomeCents: 300_000n }).options[0]).toMatchObject({ laterMonths: null, smallerRemainingCents: null });
  });
});
