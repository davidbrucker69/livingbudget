import { describe, expect, it } from "vitest";
import { atHigherPrice, monthShare, priceRiseForMargin, priceRiseToCover, runForecast, timedFlow, type ForecastInput } from "../src/index.js";

const sum = (m: Map<string, bigint>, month = "") => [...m].filter(([d]) => d.startsWith(month)).reduce((a, [, v]) => a + v, 0n);

describe("a year by month", () => {
  it("is even without a pattern, follows one when given, and always adds up to the year", () => {
    const year = 100_000_01n;
    for (const w of [null, [1n, 0n, 0n, 3n, 5n, 9n, 9n, 7n, 3n, 2n, 0n, 0n]]) {
      expect(Array.from({ length: 12 }, (_, i) => monthShare(year, w, i + 1)).reduce((a, b) => a + b, 0n)).toBe(year);
    }
    expect(monthShare(1200n, null, 7)).toBe(100n);
    const w = Array.from({ length: 12 }, (_, i) => (i === 5 ? 3n : i === 6 ? 1n : 0n));
    expect([monthShare(400n, w, 5), monthShare(400n, w, 6), monthShare(400n, w, 7)]).toEqual([0n, 300n, 100n]);
  });
});

describe("when customers pay", () => {
  const flow = { yearCents: 1_200_000n, weights: null, owedCents: 0n, owedOn: "2027-01-01" };
  it("lands on the day of the sale with no wait", () => {
    const m = timedFlow({ ...flow, days: 0 }, "2027-01-01", "2027-03-31");
    expect([sum(m, "2027-01"), sum(m, "2027-02"), sum(m, "2027-03")]).toEqual([100_000n, 100_000n, 100_000n]);
  });
  it("comes in later by the days they take, so a new business waits for its first money", () => {
    const m = timedFlow({ ...flow, days: 45 }, "2027-01-01", "2027-03-31");
    expect(sum(m, "2027-01")).toBe(0n);
    // January 1 is paid February 15: 14 of January's 31 days are paid in February.
    expect(sum(m, "2027-02")).toBe((100_000n * 14n) / 31n);
    expect([...m.keys()].sort()[0]).toBe("2027-02-15");
  });
  it("brings in what is already owed over the same wait, and nothing before today", () => {
    const owed = { ...flow, yearCents: 0n, owedCents: 90_000n, days: 30 };
    expect(sum(timedFlow(owed, "2027-01-01", "2027-12-31"))).toBe(90_000n);
    expect(sum(timedFlow(owed, "2027-01-17", "2027-12-31"))).toBe(45_000n);
    expect(sum(timedFlow({ ...owed, days: 0 }, "2027-01-01", "2027-12-31"))).toBe(90_000n);
  });
});

describe("prices", () => {
  it("rounds the rise up so it is enough", () => {
    expect(priceRiseToCover(300_000_00n, 10_000_00n)).toBe(34n); // 3.33% is 3.4%
    expect(atHigherPrice(300_000_00n, 34n)).toBe(310_200_00n);
    expect(priceRiseToCover(0n, 5n)).toBeNull();
    expect(priceRiseToCover(100n, -5n)).toBe(0n);
  });
  it("finds the rise that leaves a target profit when costs stay the same", () => {
    // Costs 95,000 on sales of 100,000: 10% profit takes 105,555.56 in sales, a 5.6% rise.
    expect(priceRiseForMargin(100_000_00n, 95_000_00n, 1000n)).toBe(56n);
    const sales = atHigherPrice(100_000_00n, 56n);
    expect((sales - 95_000_00n) * 10n >= sales).toBe(true);
    expect(priceRiseForMargin(100_000_00n, 80_000_00n, 1000n)).toBe(0n);
    expect(priceRiseForMargin(100_000_00n, 80_000_00n, 10_000n)).toBeNull();
  });
});

describe("flows and groups in the forecast", () => {
  it("adds each day's money, and totals each group", () => {
    const base: ForecastInput = { today: "2027-01-01", months: 1, startCashCents: 10_000n, income: [], spending: [], savings: [], debts: [], payoff: null, changes: [] };
    const rows = runForecast({
      ...base,
      spending: [
        { name: "Rent", group: "overhead", plannedCents: [20_000n, 20_000n], dated: [{ name: "Rent", amountCents: 20_000n, monthlyCents: 20_000n, frequency: "monthly", startsOn: "2027-01-01" }] },
        { name: "Software", group: "overhead", plannedCents: [3_100n, 2_800n], dated: [] },
      ],
      flows: [
        { name: "Customers", on: new Map([["2027-01-10", 50_000n]]) },
        { name: "Job costs", out: true, group: "jobs", on: new Map([["2027-02-03", 7_000n]]) },
      ],
    });
    expect(rows[0]).toMatchObject({ incomeCents: 50_000n, groups: { overhead: 23_100n }, lowOn: "2027-01-09", short: { on: "2027-01-01", because: "Rent" }, endCashCents: 36_900n });
    expect(rows[1]).toMatchObject({ groups: { overhead: 22_800n, jobs: 7_000n }, endCashCents: 7_100n });
  });
});
