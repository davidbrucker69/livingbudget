import { describe, expect, it } from "vitest";
import { dollars } from "@livingbudget/money";
import { runPersonalRules, type PersonalCategory, type MonthlyActual, type Commitment, type PersonalInput } from "../src/index.js";

const M = ["2027-01", "2027-02", "2027-03"];
const cat = (id: string, name: string, kind: PersonalCategory["kind"], planned: number, extra: Partial<PersonalCategory> = {}): PersonalCategory => ({
  id, name, kind, plannedCents: dollars(planned), flexible: false, priority: 10, monthlyBill: false, ...extra,
});
const act = (categoryId: string | null, amounts: number[], extra: Partial<MonthlyActual> = {}): MonthlyActual[] =>
  amounts.map((a, i) => ({ month: M[i]!, categoryId, amountCents: dollars(a), txnCount: a === 0 ? 0 : 1, ...extra }));

describe("personal worked example 1: groceries", () => {
  it("proposes $930", () => {
    const r = runPersonalRules({
      reviewMonth: "2027-04",
      categories: [cat("groceries", "Groceries", "variable", 800)],
      actuals: act("groceries", [930, 960, 900]),
      commitments: [],
    });
    expect(r.findings).toHaveLength(1);
    const f = r.findings[0]!;
    expect(f.key).toBe("cat:groceries");
    expect(f.fromCents).toBe(80_000n);
    expect(f.toCents).toBe(93_000n);
    expect(f.ruleText).toBe("Groceries averaged $930 a month over the last 3 months against a plan of $800.");
  });
});

function example2(): PersonalInput {
  return {
    reviewMonth: "2027-04",
    categories: [
      cat("pay", "Paychecks", "income", 6200),
      cat("groceries", "Groceries", "variable", 800),
      cat("rent", "Rent", "fixed_bill", 1850, { monthlyBill: true }),
      cat("car", "Car payment", "debt_payment", 412),
      cat("extra_debt", "Extra debt payment", "debt_payment", 300),
      cat("dining", "Dining", "variable", 400, { flexible: true, priority: 1 }),
      cat("fun", "Entertainment", "variable", 200, { flexible: true, priority: 1 }),
      cat("savings", "Savings", "savings", 500),
      cat("utilities", "Utilities and other bills", "fixed_bill", 1588),
    ],
    actuals: [
      ...act("pay", [5700, 5700, 5700]),
      ...act("groceries", [930, 960, 900]),
      ...act("rent", [1850, 1850, 1850]),
      ...act("car", [412, 412, 412]),
      ...act("extra_debt", [300, 300, 300]),
      ...act("dining", [400, 400, 400]),
      ...act("fun", [200, 200, 200]),
      ...act("savings", [500, 500, 500]),
      ...act("utilities", [1588, 1588, 1588]),
    ],
    commitments: [
      { id: "c_rent", categoryId: "rent", name: "Rent", monthlyCents: dollars(1850), locked: true },
      { id: "c_car", categoryId: "car", name: "Car payment", monthlyCents: dollars(412), locked: true },
      { id: "c_extra", categoryId: "extra_debt", name: "Extra debt payment", monthlyCents: dollars(300), locked: true },
    ] satisfies Commitment[],
  };
}

describe("personal worked example 2: income drop and balancing", () => {
  it("lowers income, raises groceries, trims Dining/Entertainment 20% and savings to $140; locked items untouched", () => {
    const r = runPersonalRules(example2());
    const byKey = Object.fromEntries(r.findings.map((f) => [f.key, f]));
    expect(Object.keys(byKey).sort()).toEqual(["balance:dining", "balance:fun", "cat:groceries", "income", "savings:savings"]);
    expect(byKey["income"]!.toCents).toBe(dollars(5700));
    expect(byKey["cat:groceries"]!.toCents).toBe(dollars(930));
    expect(byKey["balance:dining"]!.toCents).toBe(dollars(320));
    expect(byKey["balance:fun"]!.toCents).toBe(dollars(160));
    expect(byKey["savings:savings"]!.toCents).toBe(dollars(140));
    expect(byKey["balance:dining"]!.ruleText).toContain("-$480");
    for (const f of r.findings) expect(["rent", "car", "extra_debt"]).not.toContain(f.target.id);
    expect(r.projectedSurplusCents).toBe(0n);
  });

  it("reports a leftover shortfall when trims and savings are not enough", () => {
    const input = example2();
    input.actuals = input.actuals.map((a) => (a.categoryId === "pay" ? { ...a, amountCents: dollars(5000) } : a));
    const r = runPersonalRules(input);
    const short = r.findings.find((f) => f.key === "balance")!;
    expect(short.toCents).toBeNull();
    expect(short.ruleText).toContain("$560");
  });
});

describe("personal rules edge cases", () => {
  it("never cuts a category below its locked commitments", () => {
    const r = runPersonalRules({
      reviewMonth: "2027-04",
      categories: [cat("ins", "Insurance", "fixed_bill", 300)],
      actuals: act("ins", [100, 100, 100]),
      commitments: [{ id: "c", categoryId: "ins", name: "Policy", monthlyCents: dollars(200), locked: true }],
    });
    expect(r.findings[0]!.toCents).toBe(dollars(200));
  });

  it("never cuts a category with no spending in the window", () => {
    const r = runPersonalRules({
      reviewMonth: "2027-04",
      categories: [cat("gifts", "Gifts", "variable", 300), cat("food", "Food", "variable", 100)],
      actuals: act("food", [100, 100, 100]),
      commitments: [],
    });
    expect(r.findings).toEqual([]);
  });

  it("finds new unbudgeted spending such as a forgotten subscription", () => {
    const r = runPersonalRules({
      reviewMonth: "2027-04",
      categories: [cat("food", "Food", "variable", 100)],
      actuals: [...act("food", [100, 100, 100]), ...act(null, [22, 22, 22], { groupId: "streamco", groupName: "StreamCo" })],
      commitments: [],
    });
    expect(r.findings.map((f) => [f.key, f.toCents])).toEqual([["new:streamco", 2_000n]]);
  });

  it("skips with too little data", () => {
    const r = runPersonalRules({ reviewMonth: "2027-04", categories: [cat("food", "Food", "variable", 100)], actuals: act("food", [0, 0, 200]), commitments: [] });
    expect(r.findings).toEqual([]);
    expect(r.skippedReason).not.toBeNull();
  });

  it("is deterministic and does not mutate its input", () => {
    const input = example2();
    const snapshot = JSON.stringify(input, (_, v) => (typeof v === "bigint" ? v.toString() : v));
    const a = runPersonalRules(input);
    const b = runPersonalRules(input);
    expect(a).toEqual(b);
    expect(JSON.stringify(input, (_, v) => (typeof v === "bigint" ? v.toString() : v))).toBe(snapshot);
  });
});
