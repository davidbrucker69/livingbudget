import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { extraToFinishBy, minimumPaysDown, monthlyInterest, payoffOrder, runPayoff, type DebtInput } from "../src/index.js";

const d = (id: string, balance: bigint, rate: number, min: bigint): DebtInput => ({ id, name: id, balanceCents: balance, rateMilliPct: rate, minimumCents: min });
const base = { order: "smallest" as const, extraCents: 0n, startMonth: "2027-01" };

describe("debt payoff", () => {
  it("charges a month of interest rounded half up to the cent", () => {
    expect(monthlyInterest(100_000n, 24_000)).toBe(2_000n); // 24% on $1,000.00 is $20.00 a month
    expect(monthlyInterest(100_000n, 24_990)).toBe(2_083n); // 2082.5 cents rounds up
    expect(monthlyInterest(50_000n, 0)).toBe(0n);
  });

  it("works a small debt by hand to the cent", () => {
    // $100.00 at 12%, $40.00 a month: 101.00-40=61.00; 61.61-40=21.61; 21.83 paid in full.
    const r = runPayoff({ ...base, debts: [d("a", 10_000n, 12_000, 4_000n)] });
    expect(r.schedule.map((m) => [m.month, m.paidCents, m.interestCents, m.leftCents])).toEqual([
      ["2027-01", 4_000n, 100n, 6_100n],
      ["2027-02", 4_000n, 61n, 2_161n],
      ["2027-03", 2_183n, 22n, 0n],
    ]);
    expect(r).toMatchObject({ payoffMonth: "2027-03", months: 3, interestCents: 183n });
  });

  it("moves a paid off debt's payment to the next debt, and not when only minimums are paid", () => {
    const debts = [d("small", 10_000n, 0, 5_000n), d("big", 40_000n, 0, 5_000n)];
    const plan = runPayoff({ ...base, debts });
    expect(plan.schedule[2]!.payments).toEqual({ big: 10_000n });
    expect(plan.payoffMonth).toBe("2027-05");
    expect(plan.debts).toEqual([{ id: "small", payoffMonth: "2027-02" }, { id: "big", payoffMonth: "2027-05" }]);
    expect(runPayoff({ ...base, debts, rollOver: false }).payoffMonth).toBe("2027-08");
  });

  it("orders by balance or by rate, and the highest rate never costs more interest here", () => {
    const debts = [d("card", 500_000n, 27_990, 15_000n), d("store", 60_000n, 9_000, 3_000n)];
    expect(payoffOrder(debts, "smallest").map((x) => x.id)).toEqual(["store", "card"]);
    expect(payoffOrder(debts, "highest_rate").map((x) => x.id)).toEqual(["card", "store"]);
    const small = runPayoff({ ...base, debts, extraCents: 20_000n });
    const rate = runPayoff({ ...base, debts, extraCents: 20_000n, order: "highest_rate" });
    expect(rate.interestCents! < small.interestCents!).toBe(true);
  });

  it("says never when the payment does not cover the interest", () => {
    const stuck = d("stuck", 1_000_000n, 30_000, 20_000n); // $250.00 a month of interest
    expect(minimumPaysDown(stuck)).toBe(false);
    expect(runPayoff({ ...base, debts: [stuck] })).toMatchObject({ payoffMonth: null, months: null, interestCents: null });
    expect(runPayoff({ ...base, debts: [stuck], extraCents: 20_000n }).payoffMonth).not.toBeNull();
  });

  it("handles no debts", () => {
    expect(runPayoff({ ...base, debts: [] })).toMatchObject({ payoffMonth: null, months: 0, interestCents: 0n, schedule: [] });
  });

  it("finds the smallest whole-dollar extra for a date", () => {
    const debts = [d("a", 120_000n, 0, 5_000n)];
    expect(extraToFinishBy({ debts, order: "smallest", startMonth: "2027-01" }, "2027-12")).toBe(5_000n);
    expect(extraToFinishBy({ debts, order: "smallest", startMonth: "2027-01" }, "2030-01")).toBe(0n);
    expect(extraToFinishBy({ debts, order: "smallest", startMonth: "2027-01" }, "2026-12")).toBeNull();
  });

  it("always pays exactly the balances plus the interest", () => {
    fc.assert(
      fc.property(
        fc.array(fc.record({ b: fc.integer({ min: 1, max: 3_000_000 }), r: fc.integer({ min: 0, max: 36_000 }), m: fc.integer({ min: 1, max: 80_000 }) }), { minLength: 1, maxLength: 5 }),
        fc.integer({ min: 0, max: 100_000 }),
        fc.constantFrom("smallest" as const, "highest_rate" as const),
        (xs, extra, order) => {
          const debts = xs.map((x, i) => d(`d${i}`, BigInt(x.b), x.r, BigInt(x.m)));
          const r = runPayoff({ debts, order, extraCents: BigInt(extra), startMonth: "2027-01" });
          const paid = r.schedule.reduce((a, m) => a + m.paidCents, 0n);
          const interest = r.schedule.reduce((a, m) => a + m.interestCents, 0n);
          const left = r.schedule.at(-1)!.leftCents;
          expect(paid + left).toBe(debts.reduce((a, x) => a + x.balanceCents, 0n) + interest);
          if (r.months !== null) expect(left).toBe(0n);
        },
      ),
      { numRuns: 60 },
    );
  });
});
