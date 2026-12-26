import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withTenant, type Tx } from "@livingbudget/db";
import { testDatabase, type TestDb } from "@livingbudget/db/testing";
import type { Plaid } from "@livingbudget/connectors";
import {
  addDebt,
  addPlannedChange,
  applySetupFix,
  callerIn,
  closeTenant,
  createTenant,
  debtFreeMonth,
  debtPlan,
  emptyAnswers,
  exportTenantData,
  finishSetup,
  forecastView,
  lateAtSetup,
  listBills,
  listDebts,
  listGoals,
  listIncomeSources,
  listPlannedChanges,
  myWhys,
  openBudgets,
  openSetup,
  payoffView,
  plansOver,
  saveDebtPlan,
  saveSetupStep,
  setupPayoff,
  setupState,
  setupTotals,
  signUp,
  startSetup,
  stepsFor,
  stopBill,
  updateDebtBalance,
  type Caller,
  type SetupAnswers,
  type SetupFix,
  type SetupStep,
} from "../src/index.js";

// Guided setup, the payoff plan and the forecast end to end on a real database: a draft that
// changes nothing until finished, one that writes a whole budget, a second run that edits it,
// and reasons only their writer can read. Made up data.

let db: TestDb;
let owner: string, partner: string, viewer: string, home: string, other: string;
const today = "2026-11-10";
const inHome = <T>(tenantId: string, userId: string, fn: (tx: Tx, c: Caller) => Promise<T>) =>
  withTenant(db.app, { userId, tenantId }, async (tx) => fn(tx, await callerIn(tx, userId, tenantId)));
const as = <T>(userId: string, fn: (tx: Tx, c: Caller) => Promise<T>) => inHome(home, userId, fn);
const save = (step: SetupStep, patch: Partial<SetupAnswers>, day = today, who = owner) => as(who, (tx, c) => saveSetupStep(tx, c, step, patch, day));
const paid = (t: string) => db.owner`UPDATE entitlements SET plan = 'personal_paid' WHERE tenant_id = ${t}`;

/** Every active category's plan in one month, by name. */
const planIn = (month: string) =>
  as(owner, async (tx) => {
    const { planned } = await plansOver(tx, [month]);
    const out: Record<string, bigint> = {};
    for (const r of await tx`SELECT id, name FROM categories WHERE active`) out[r.name as string] = planned(r.id as string)[0]!;
    return out;
  });

const answers: Partial<SetupAnswers> = {
  situations: ["debt", "partner", "change"],
  goals: [
    { key: "a", ref: null, kind: "savings", name: "Emergency money", why: "So a flat tire is not a crisis.", target: "60000", date: "2027-04-30", saved: "0" },
    { key: "b", ref: null, kind: "debt", name: "", why: "I want to sleep at night.", target: "0", date: "", saved: "0" },
  ],
  incomes: [
    { ref: null, name: "Salary", amount: "200000", frequency: "biweekly", nextOn: "2026-11-13", varies: false, usual: "", best: "" },
    { ref: null, name: "Side work", amount: "10000", frequency: "monthly", nextOn: "", varies: true, usual: "30000", best: "50000" },
  ],
  cash: "150000",
  bills: [
    { ref: null, name: "Rent", amount: "160000", frequency: "monthly", nextOn: "2026-12-01", locked: true, paidBy: "Sam" },
    { ref: null, name: "Car insurance", amount: "120000", frequency: "yearly", nextOn: "2027-03-15", locked: true, paidBy: "" },
  ],
  spending: [
    { name: "Groceries", amount: "60000", flexible: false },
    { name: "Dining", amount: "20000", flexible: true },
  ],
  personal: "6000",
  debts: [
    { ref: null, name: "Visa", kind: "credit_card", balance: "300000", rate: 24_990, minimum: "9000", dueOn: "2026-11-20", pastDue: false },
    { ref: null, name: "Store card", kind: "credit_card", balance: "50000", rate: 19_990, minimum: "3500", dueOn: "2026-11-25", pastDue: true },
  ],
  order: "smallest",
  extra: "10000",
  changes: [{ ref: null, name: "Daycare ends", amount: "20000", startsOn: "2027-02-01", endsOn: "", once: false }],
};

async function fillAll(day = today) {
  for (const s of ["situation", "goals", "income", "bills", "spending", "personal", "debts", "changes"] as const) await save(s, answers, day);
}

beforeAll(async () => {
  db = await testDatabase();
  const make = async (e: string) => (await signUp(db.app, { email: `${e}@setup.test`, name: e, password: "a long test password" }))!;
  [owner, partner, viewer] = [await make("owner"), await make("partner"), await make("viewer")];
  home = await createTenant(db.app, owner, { mode: "personal", name: "Home", acceptTerms: true });
  other = await createTenant(db.app, partner, { mode: "personal", name: "Other", acceptTerms: true });
  await db.owner`INSERT INTO user_tenant_memberships (user_id, tenant_id, role) VALUES (${partner}, ${home}, 'editor'), (${viewer}, ${home}, 'viewer')`;
  await paid(home);
}, 60_000);

afterAll(async () => {
  await db?.close();
});

describe("a draft", () => {
  it("is each person's own, needs an editor, and changes nothing in the budget", async () => {
    await expect(as(viewer, (tx, c) => startSetup(tx, c, today))).rejects.toThrow(/owner or editor/);
    expect(await as(owner, setupState)).toBe("none");
    await as(owner, (tx, c) => startSetup(tx, c, today));
    await fillAll();
    expect(await as(owner, setupState)).toBe("open");
    expect(await as(partner, setupState)).toBe("none");
    expect(await as(partner, (tx) => tx`SELECT id FROM setup_runs`)).toHaveLength(0);
    for (const t of ["categories", "commitments", "debts", "budgets", "goal_whys"]) expect(await db.owner`SELECT 1 FROM ${db.owner(t)} WHERE tenant_id = ${home}`, t).toHaveLength(0);
    expect(stepsFor((await as(owner, openSetup))!.answers)).toContain("changes");
  });

  it("refuses answers that would not make sense", async () => {
    await expect(save("situation", { situations: [] })).rejects.toThrow(/at least one/);
    await expect(save("income", { incomes: [] })).rejects.toThrow(/at least one kind of pay/);
    await expect(save("income", { incomes: [{ ...answers.incomes![1]!, usual: "5000" }] })).rejects.toThrow(/lowest month/);
    await expect(save("goals", { goals: [{ ...answers.goals![0]!, date: "2026-01-01" }] })).rejects.toThrow(/from today on/);
    await expect(save("goals", { goals: Array(4).fill(answers.goals![0]) })).rejects.toThrow(/3 goals/);
    await expect(save("spending", { spending: [{ name: "rent", amount: "100", flexible: false }] })).rejects.toThrow(/used twice/);
    await expect(save("personal", { personal: null })).rejects.toThrow(/amount for yourself/);
    await expect(save("debts", { debts: [{ ...answers.debts![0]!, minimum: "0" }] })).rejects.toThrow(/required monthly payment/);
    await expect(save("bills", { bills: [{ ...answers.bills![0]!, nextOn: "2026-11-01" }] })).rejects.toThrow(/has passed/);
    await expect(save("bills", { bills: [{ ...answers.bills![0]!, amount: "-5" }] })).rejects.toThrow(/amount for Rent/);
  });

  it("does the monthly math in the engine and checks the plan fits", async () => {
    const t = await as(owner, async (tx, c) => setupTotals(tx, (await openSetup(tx, c))!.answers, today));
    // 2,000.00 every two weeks is 4,333.33 a month; the side work counts at its lowest month.
    expect(t.incomeCents).toBe(443_333n);
    expect(t.billsCents).toBe(170_000n);
    expect(t.debtMinimumsCents).toBe(12_500n);
    expect(t.goals).toMatchObject([{ name: "Emergency money", monthlyCents: 12_000n, monthsLeft: 5 }]);
    expect(t.reality).toMatchObject({ fits: true, leftBeforeGoalsCents: 174_833n, leftCents: 152_833n });
  });
});

describe("a plan that does not fit", () => {
  const over = [{ name: "Groceries", amount: "187833", flexible: false }, { name: "Dining", amount: "50000", flexible: true }];
  const reality = () => as(owner, async (tx, c) => (await setupTotals(tx, (await openSetup(tx, c))!.answers, today)).reality);
  const fix = (f: SetupFix) => as(owner, (tx, c) => applySetupFix(tx, c, f, today));
  const reset = async () => {
    await save("goals", { goals: answers.goals! });
    await save("spending", { spending: over });
    await save("debts", { debts: answers.debts!, extra: answers.extra! });
  };

  it.each<SetupFix>([{ how: "later", goal: "a" }, { how: "smaller", goal: "a" }, { how: "extra" }, { how: "trims" }])("fits after taking the option %o", async (f) => {
    await reset();
    expect((await reality()).fits).toBe(false);
    await fix(f);
    expect((await reality()).fits).toBe(true);
    await expect(fix({ how: "extra" })).rejects.toThrow(/have changed/);
  });

  it("goes back to the answers as they were", async () => {
    await save("goals", { goals: answers.goals! });
    await save("debts", { debts: answers.debts!, extra: answers.extra! });
    await save("spending", { spending: answers.spending! });
    expect((await reality()).fits).toBe(true);
  });
});

describe("finishing", () => {
  it("will not write a plan that does not fit unless the person keeps it", async () => {
    await save("spending", { spending: [{ name: "Groceries", amount: "400000", flexible: false }] });
    await expect(as(owner, (tx, c) => finishSetup(tx, c, today))).rejects.toThrow(/does not fit/);
    await save("check", { keepAnyway: true });
    // Changing a number afterwards means looking again.
    await save("spending", { spending: answers.spending! });
    expect((await as(owner, openSetup))!.answers.keepAnyway).toBe(false);
  });

  it("writes the budget, bills, debts, goals, reasons and changes together", async () => {
    await as(owner, (tx, c) => finishSetup(tx, c, today));
    expect(await as(owner, setupState)).toBe("done");
    expect(await planIn("2026-12")).toEqual({
      Salary: 433_333n, "Side work": 10_000n, Rent: 160_000n, "Car insurance": 10_000n, Groceries: 60_000n, Dining: 20_000n,
      "Money for you": 6_000n, "Emergency money": 12_000n, Visa: 9_000n, "Store card": 3_500n, "Extra debt payment": 10_000n,
    });
    const bills = await as(owner, (tx) => listBills(tx, today));
    expect(bills.find((b) => b.name === "Rent")).toMatchObject({ locked: true, paidBy: "Sam", debtId: null });
    expect(bills.find((b) => b.name === "Visa")).toMatchObject({ locked: true, amountCents: 9_000n });
    expect(bills.find((b) => b.name === "Visa")!.debtId).toBeTruthy();
    const [ins] = await db.owner`SELECT kind, monthly_bill FROM categories WHERE name = 'Car insurance'`;
    expect(ins).toMatchObject({ kind: "fixed_bill", monthly_bill: true });
    const [mine] = await db.owner`SELECT kind, flexible FROM categories WHERE name = 'Money for you'`;
    expect(mine).toMatchObject({ kind: "variable", flexible: false });
    expect(await as(owner, (tx) => listGoals(tx, today))).toMatchObject([{ name: "Emergency money", schedule: { amountCents: 12_000n } }]);
    expect(await as(owner, (tx) => listPlannedChanges(tx))).toHaveLength(1);
    await expect(as(owner, (tx, c) => finishSetup(tx, c, today))).rejects.toThrow(/Start setup again/);
  });

  it("keeps a debt's bill in step with the debt", async () => {
    const bill = (await as(owner, (tx) => listBills(tx, today))).find((b) => b.name === "Visa")!;
    await expect(as(owner, (tx, c) => stopBill(tx, c, bill.id))).rejects.toThrow(/Debts/);
  });

  it("shows a reason only to the person who wrote it", async () => {
    expect((await as(owner, myWhys)).map((w) => [w.kind, w.goal, w.why])).toEqual([
      ["savings", "Emergency money", "So a flat tire is not a crisis."],
      ["debt", null, "I want to sleep at night."],
    ]);
    expect(await as(partner, myWhys)).toEqual([]);
    expect(await as(partner, (tx) => tx`SELECT id FROM goal_whys`)).toHaveLength(0);
    // Not in a co-owner's export, nor in the audit trail everyone can read.
    await db.owner`UPDATE user_tenant_memberships SET role = 'co_owner' WHERE user_id = ${partner} AND tenant_id = ${home}`;
    expect(JSON.stringify(await as(partner, (tx, c) => exportTenantData(tx, c)), (_, v) => (typeof v === "bigint" ? String(v) : v))).not.toMatch(/flat tire|sleep at night/);
    expect(JSON.stringify(await as(owner, (tx, c) => exportTenantData(tx, c)), (_, v) => (typeof v === "bigint" ? String(v) : v))).toMatch(/flat tire/);
    expect(JSON.stringify(await db.owner`SELECT * FROM audit_log`, (_, v) => (typeof v === "bigint" ? String(v) : v))).not.toMatch(/flat tire|sleep at night/);
  });
});

describe("the payoff plan and forecast", () => {
  it("shows the debt-free month on Free, and keeps the comparison and the full year to the paid plan", async () => {
    await inHome(other, partner, (tx, c) => addDebt(tx, c, { name: "Card", kind: "credit_card", balanceCents: 100_000n, rateMilliPct: 0, minimumCents: 10_000n, dueOn: "2026-11-20" }, today));
    await inHome(other, partner, (tx, c) => saveDebtPlan(tx, c, { order: "smallest", extraCents: 10_000n }, today));
    expect(await inHome(other, partner, (tx) => debtFreeMonth(tx, today))).toBe("2027-04");
    const draft = { ...emptyAnswers(), debts: answers.debts!, extra: "10000" };
    const free = await inHome(other, partner, async (_tx, c) => setupPayoff(c, draft, today));
    const paidPlan = await as(owner, async (_tx, c) => setupPayoff(c, draft, today));
    expect(free).toEqual({ payoffMonth: paidPlan!.payoffMonth, interestSavedCents: null });
    expect(paidPlan!.interestSavedCents! > 0n).toBe(true);
    await expect(inHome(other, partner, (tx, c) => payoffView(tx, c, today))).rejects.toThrow();
    const f = await inHome(other, partner, (tx, c) => forecastView(tx, c, today));
    expect(f).toMatchObject({ full: false, asIs: [] });
    expect(f.plan.map((m) => m.month)).toEqual(["2026-11", "2026-12"]);
    await expect(inHome(other, partner, (tx, c) => forecastView(tx, c, today, { extraCents: 100n }))).rejects.toThrow();
  });

  it("compares the orders and tries another extra without saving it", async () => {
    const v = await as(owner, (tx, c) => payoffView(tx, c, today));
    expect(v.debts.map((d) => d.name)).toEqual(["Visa", "Store card"]);
    expect(v.chosen.payoffMonth).toBe(v.plan.payoffMonth);
    expect(v.moved).toBeNull();
    expect(v.minimumsOnly.months!).toBeGreaterThan(v.chosen.months!);
    const more = await as(owner, (tx, c) => payoffView(tx, c, today, { extraCents: 50_000n }));
    expect(more.chosen.months!).toBeLessThan(v.chosen.months!);
    expect((await as(owner, debtPlan))!.extraCents).toBe(10_000n);
  });

  it("runs pay, bills, debts, goals and changes forward", async () => {
    const f = await as(owner, (tx, c) => forecastView(tx, c, today));
    expect(f.plan).toHaveLength(13);
    expect(f.plan[0]).toMatchObject({ month: "2026-11", partial: true });
    expect(f.plan.find((m) => m.month === "2027-02")!.changesCents).toBe(20_000n);
    // The yearly insurance lands in the month it is due, not a twelfth at a time.
    expect(f.plan.find((m) => m.month === "2027-03")!.billsCents - f.plan.find((m) => m.month === "2027-01")!.billsCents).toBe(120_000n);
    expect(f.plan.at(-1)!.debtLeftCents).toBeLessThan(f.asIs.at(-1)!.debtLeftCents);
    expect(f.plan.at(-1)!.savedCents).toBe(60_000n);
  });

  it("moves a paid off debt's payment to the next one", async () => {
    const store = (await as(owner, listDebts)).find((d) => d.name === "Store card")!;
    await as(owner, (tx, c) => updateDebtBalance(tx, c, store.id, 0n, today));
    expect((await as(owner, listDebts)).map((d) => d.name)).toEqual(["Visa"]);
    expect((await as(owner, debtPlan))!.extraCents).toBe(13_500n);
    expect(await planIn("2026-12")).toMatchObject({ "Store card": 0n, "Extra debt payment": 13_500n });
    expect(await planIn("2026-11")).toMatchObject({ "Store card": 3_500n, "Extra debt payment": 10_000n });
  });

  it("says when the payoff date has moved and what brings it back", async () => {
    const visa = (await as(owner, listDebts))[0]!;
    await as(owner, (tx, c) => updateDebtBalance(tx, c, visa.id, 400_000n, today));
    const v = await as(owner, (tx, c) => payoffView(tx, c, today));
    expect(v.moved!.to! > v.moved!.from).toBe(true);
    const back = await as(owner, (tx, c) => payoffView(tx, c, today, { extraCents: v.moved!.extraToReturnCents! }));
    expect(back.chosen.payoffMonth! <= v.moved!.from).toBe(true);
    await as(owner, (tx, c) => saveDebtPlan(tx, c, { order: "highest_rate", extraCents: 20_000n }, today));
    expect((await as(owner, (tx, c) => payoffView(tx, c, today))).moved).toBeNull();
  });
});

describe("running it again", () => {
  it("starts from what is there and finishing unchanged leaves the plan alone", async () => {
    const before = await planIn("2026-12");
    const run = await as(owner, (tx, c) => startSetup(tx, c, today));
    expect(run.answers.incomes.map((s) => s.name)).toEqual(["Salary", "Side work"]);
    expect(run.answers.bills.map((b) => b.name).sort()).toEqual(["Car insurance", "Rent"]);
    expect(run.answers.spending.map((s) => s.name).sort()).toEqual(["Dining", "Groceries"]);
    expect(run.answers).toMatchObject({ personal: "6000", order: "highest_rate", extra: "20000", cash: "150000" });
    expect(run.answers.goals.map((g) => g.why)).toEqual(["So a flat tire is not a crisis.", "I want to sleep at night."]);
    await save("situation", { situations: ["debt"] });
    await as(owner, (tx, c) => finishSetup(tx, c, today));
    expect(await planIn("2026-12")).toEqual(before);
    expect(await as(owner, listIncomeSources)).toHaveLength(2);
    expect(await as(owner, (tx) => listBills(tx, today))).toHaveLength(3);
    expect(await as(owner, (tx) => listPlannedChanges(tx))).toHaveLength(1);
    expect(await as(owner, myWhys)).toHaveLength(2);
    expect(await as(owner, (tx) => openBudgets(tx, "2026-11"))).toHaveLength(1);
  });

  it("changes and removes what the person changed and removed", async () => {
    const { answers: a } = await as(owner, (tx, c) => startSetup(tx, c, today));
    await save("situation", { situations: ["savings"] });
    await save("goals", { goals: [] });
    await save("bills", { bills: a.bills.filter((b) => b.name === "Rent").map((b) => ({ ...b, amount: "150000" })) });
    await save("spending", { spending: a.spending.filter((s) => s.name === "Groceries") });
    await save("debts", { debts: [], extra: "0" });
    await as(owner, (tx, c) => finishSetup(tx, c, today));
    const p = await planIn("2026-12");
    expect(p).toMatchObject({ Rent: 150_000n, "Car insurance": 0n, Dining: 0n, Groceries: 60_000n, "Emergency money": 0n, Salary: 433_333n });
    expect((await as(owner, (tx) => listBills(tx, today))).map((b) => [b.name, b.locked])).toEqual([["Rent", true]]);
    expect(await as(owner, listDebts)).toHaveLength(0);
    expect(p["Extra debt payment"]).toBe(0n);
    expect(await as(owner, myWhys)).toHaveLength(0);
  });

  it("counts a missed bill payment now, once, on top of the next one", async () => {
    const { answers: a } = await as(owner, (tx, c) => startSetup(tx, c, today));
    const before = (await as(owner, (tx, c) => forecastView(tx, c, today))).plan[0]!.endCashCents;
    await save("situation", { situations: ["behind"] });
    await save("bills", { bills: a.bills.map((b) => ({ ...b, late: true })) });
    await as(owner, (tx, c) => finishSetup(tx, c, today));
    expect(await as(owner, lateAtSetup)).toEqual([{ name: "Rent", amountCents: 150_000n }]);
    expect((await as(owner, (tx, c) => forecastView(tx, c, today))).plan[0]!.endCashCents).toBe(before - 150_000n);
    expect((await as(owner, (tx, c) => startSetup(tx, c, today))).answers.bills[0]!.late).toBeFalsy();
  });

  it("in December plans the year ahead and carries the rest of the plan over", async () => {
    const dec = "2026-12-27";
    await as(owner, (tx, c) => startSetup(tx, c, dec));
    await save("situation", { situations: ["scratch"] }, dec);
    await as(owner, (tx, c) => finishSetup(tx, c, dec));
    const [b] = await as(owner, (tx) => openBudgets(tx, "2027-01"));
    expect(b!.budgetYear).toBe(2027);
    expect(await planIn("2027-06")).toMatchObject({ Rent: 150_000n, Groceries: 60_000n, Salary: 433_333n });
    expect(await planIn("2026-12")).toMatchObject({ Rent: 150_000n });
  });
});

describe("leaving", () => {
  it("removes reasons and drafts with the person, and everything with the budget", async () => {
    const run = (u: string) => as(u, (tx, c) => startSetup(tx, c, today));
    await run(partner);
    expect(await db.owner`SELECT 1 FROM setup_runs WHERE user_id = ${partner}`).toHaveLength(1);
    await db.owner`UPDATE users SET deleted_at = now() WHERE id = ${partner}`;
    expect(await db.owner`SELECT 1 FROM setup_runs WHERE user_id = ${partner}`).toHaveLength(0);
    await as(owner, (tx, c) => addPlannedChange(tx, c, { name: "Bonus", amountCents: 5_000n, startsOn: "2027-01-05", once: true }));
    await closeTenant(db.app, { userId: owner, tenantId: home }, { stripe: null, bank: { plaid: null as unknown as Plaid, sealKey: "" } }, "a long test password");
    for (const t of ["setup_runs", "goal_whys", "income_sources", "debts", "debt_plans", "cash_on_hand", "planned_changes"]) expect(await db.owner`SELECT 1 FROM ${db.owner(t)} WHERE tenant_id = ${home}`, t).toHaveLength(0);
  });
});
