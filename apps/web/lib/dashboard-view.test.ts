import { describe, expect, it } from "vitest";
import type { Dashboard } from "@livingbudget/core";
import { dashboardView, percent } from "./dashboard-view";

// What a customer reads: wins first, hard news once and kindly, and never a win that is not so.

const base: Dashboard = {
  business: false, today: "2026-06-18", hasPlan: true, isNew: false, canForecast: true, short: null, waiting: null, cashMonths: [], books: null,
  cash: { amountCents: 231_000n, on: "2026-06-17", fresh: true },
  saved: { savedCents: 270_000n, countedCents: 270_000n, targetCents: 420_000n, monthCents: 25_000n, goals: [
    { name: "Emergency money", savedCents: 192_000n, targetCents: 300_000n, monthCents: 15_000n, reached: false, projectedMonth: "2027-02" },
    { name: "Summer trip", savedCents: 78_000n, targetCents: 120_000n, monthCents: 10_000n, reached: false, projectedMonth: "2026-11" },
  ] },
  debt: { paidCents: 337_000n, startCents: 1_464_000n, freeMonth: "2029-03", pastDue: [], debts: [
    { name: "Car loan", startCents: 980_000n, leftCents: 833_000n, paidOff: false },
    { name: "Visa", startCents: 420_000n, leftCents: 294_000n, paidOff: false },
    { name: "Store card", startCents: 64_000n, leftCents: 0n, paidOff: true },
  ] },
  bills: { through: "2026-07-31", bills: [
    { name: "Electric", dueOn: "2026-06-21", amountCents: 11_840n, covered: true },
    { name: "Rent", dueOn: "2026-07-01", amountCents: 145_000n, covered: true },
  ] },
  spending: { budgetId: "b1", month: "2026-06", current: true, daysLeft: 12, uncategorized: 0, rows: [
    { name: "Groceries", plannedCents: 75_000n, actualCents: 41_260n },
    { name: "Clothing", plannedCents: 8_000n, actualCents: 1_900n },
    { name: "Eating out", plannedCents: 12_000n, actualCents: 15_820n },
  ] },
};
const view = (over: Partial<Dashboard> = {}) => dashboardView({ ...base, ...over }, "/app/t");
const words = (v: unknown) => JSON.stringify(v);

describe("the dashboard's words", () => {
  it("leads with wins and offers one small step", () => {
    const v = view();
    expect(v.headline).toBe("Store card is paid off");
    expect(v.wins).toEqual(["$250.00 went into savings in June", "$3,370.00 of debt is paid down", "All 2 bills are covered through July 31", "2 of 3 spending categories are within plan"]);
    expect(v.dials.map((d) => [d.name, d.value, d.of])).toEqual([
      ["Saved", "$2,700.00", "64% of $4,200.00"],
      ["Debt paid down", "$3,370.00", "23% of $14,640.00"],
      ["Bills covered", "2 of 2", "Through July 31"],
      ["Spending on plan", "2 of 3", "Categories within plan"],
    ]);
    expect(v.headsUp).toEqual([]);
    expect(v.step).toEqual({ text: "Eating out is $38.20 over plan in June. Clothing still has $61.00 left, if you want to even it out.", href: "/app/t/budget/b1?month=2026-06", cta: "Look at June" });
  });

  it("says plainly when cash could run short, and claims no covered bills", () => {
    const v = view({ short: { on: "2026-07-01", because: "Rent", lowCents: -21_200n, lowOn: "2026-07-02", days: 13, holdCovers: true }, bills: { through: "2026-07-31", bills: [base.bills!.bills[0]!, { ...base.bills!.bills[1]!, covered: false }] } });
    expect(v.headsUp).toEqual([{ title: "Cash could run short around July 1, when Rent is due", text: "The low point that month is $212.00 below zero, on July 2. You have 13 days to get ahead of it. Holding off on savings and extra debt payments would cover it.", href: "/app/t/forecast", cta: "See your options" }]);
    expect(v.wins.join()).not.toMatch(/covered/);
    expect(v.start).toBe("bills");
    expect(v.dials[2]).toMatchObject({ value: "1 of 2", note: "Rent, July 1, needs a plan" });
    // One thing at a time.
    expect(v.step).toBeNull();
  });

  it("does not cheer bills covered by an old cash number", () => {
    const v = view({ cash: { amountCents: 231_000n, on: "2026-05-01", fresh: false }, spending: null });
    expect(v.wins.join()).not.toMatch(/covered/);
    expect(v.step).toMatchObject({ cta: "Update cash" });
  });

  it("says when a debt is past due", () => {
    expect(view({ debt: { ...base.debt!, pastDue: ["Visa"] } }).headsUp[0]!.title).toBe("Visa is marked past due");
  });

  it("gives a new customer a place to start on every dial, and no made up wins", () => {
    const v = view({ hasPlan: false, isNew: true, canForecast: false, cash: null, saved: null, debt: null, bills: null, spending: null });
    expect(v).toMatchObject({ headline: "Your dashboard is ready for its first win", wins: [], start: null, step: null });
    expect(v.dials).toHaveLength(4);
    for (const d of v.dials) expect(d).toMatchObject({ percent: null, card: { href: expect.stringMatching(/^\/app\/t\//) } });
  });

  it("does not keep asking a household with no debt about debt", () => {
    expect(view({ debt: null }).dials.map((d) => d.id)).toEqual(["saved", "bills", "spending"]);
  });

  it("reads a business's books against its plan", () => {
    const books = { budgetId: "p1", through: "2026-05", salesCents: 14_830_000n, planSalesCents: 14_100_000n, months: [{ month: "2026-05", salesCents: 4_960_000n, planCents: 4_600_000n }], overhead: [
      { name: "Fuel", plannedCents: 600_000n, actualCents: 664_000n },
      { name: "Insurance", plannedCents: 400_000n, actualCents: 330_000n },
    ] };
    const cashMonths = [{ month: "2026-06", endCents: 1_690_000n, lowCents: 1_230_000n, lowOn: "2026-06-26" }, { month: "2026-07", endCents: 2_140_000n, lowCents: 1_410_000n, lowOn: "2026-07-10" }];
    const v = view({ business: true, bills: null, spending: null, books, cashMonths });
    expect(v.dials.map((d) => [d.name, d.value, d.of])).toEqual([
      ["Sales", "$148,300.00", "105% of plan through May"],
      ["Cash ahead", "2 of 2", "Months above zero"],
      ["Overhead on plan", "1 of 2", "Lines within plan"],
      ["Debt paid down", "$3,370.00", "23% of $14,640.00"],
    ]);
    expect(v.headline).toBe("Sales are $7,300.00 ahead of plan through May");
    expect(v.step!.text).toBe("Fuel is $640.00 over plan through May. Insurance still has $700.00 left, if you want to even it out.");
    // Behind plan is never the headline, and the dial says so gently.
    const behind = view({ business: true, bills: null, spending: null, cashMonths, books: { ...books, salesCents: 13_000_000n } });
    expect(behind.headline).toBe("Store card is paid off");
    expect(behind.dials[0]!.note).toBe("$11,000.00 to catch up");
  });

  it("rounds percents down, so 100% means done", () => {
    expect([percent(999n, 1000n), percent(1n, 1000n), percent(0n, 5n), percent(5n, 5n), percent(3n, 0n)]).toEqual([99, 1, 0, 100, 0]);
  });

  it("keeps to the copy rules: no dashes, two decimals, no scolding", () => {
    for (const v of [view(), view({ debt: null, saved: null }), view({ spending: null, bills: null, cash: null })]) {
      expect(words(v)).not.toMatch(/[\u2013\u2014]|fail|bad |overspent|warning/i);
      expect(words(v)).not.toMatch(/\$[\d,]+(?!\.\d\d|[\d,])/);
    }
  });
});
