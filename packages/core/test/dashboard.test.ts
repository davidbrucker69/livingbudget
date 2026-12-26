import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withTenant, type Tx } from "@livingbudget/db";
import { testDatabase, type TestDb } from "@livingbudget/db/testing";
import {
  addDebt,
  adjustGoal,
  callerIn,
  closeDebt,
  createBusinessBudget,
  createGoal,
  createTenant,
  dashboard,
  emptyAnswers,
  finishSetup,
  saveSetupStep,
  setCashOnHand,
  signUp,
  startSetup,
  updateDebtBalance,
  type Caller,
  type SetupAnswers,
  type SetupStep,
} from "../src/index.js";

// The customer's dashboard on a real database: what is saved, paid down, covered and on plan,
// and what it says when cash runs short. Made up data.

let db: TestDb;
let owner: string;
const today = "2026-11-10";

async function workspace(mode: "personal" | "business", plan: string) {
  const id = await createTenant(db.app, owner, { mode, name: "Made up", acceptTerms: true });
  await db.owner`UPDATE entitlements SET plan = ${plan} WHERE tenant_id = ${id}`;
  const as = <T>(fn: (tx: Tx, c: Caller) => Promise<T>) => withTenant(db.app, { userId: owner, tenantId: id }, async (tx) => fn(tx, await callerIn(tx, owner, id)));
  return { id, as, look: (day = today) => as((tx, c) => dashboard(tx, c, day)) };
}

const answers: Partial<SetupAnswers> = {
  situations: ["debt"],
  goals: [{ key: "a", ref: null, kind: "savings", name: "Emergency money", why: "", target: "60000", date: "2027-04-30", saved: "10000" }],
  incomes: [{ ref: null, name: "Salary", amount: "200000", frequency: "biweekly", nextOn: "2026-11-13", varies: false, usual: "", best: "" }],
  cash: "150000",
  bills: [{ ref: null, name: "Rent", amount: "160000", frequency: "monthly", nextOn: "2026-12-01", locked: true, paidBy: "" }],
  spending: [
    { name: "Groceries", amount: "60000", flexible: false },
    { name: "Dining", amount: "20000", flexible: true },
  ],
  personal: "6000",
  debts: [{ ref: null, name: "Visa", kind: "credit_card", balance: "300000", rate: 24_990, minimum: "9000", dueOn: "2026-11-20", pastDue: false }],
  order: "smallest",
  extra: "10000",
};
async function household(plan = "personal_paid") {
  const w = await workspace("personal", plan);
  await w.as((tx, c) => startSetup(tx, c, today));
  for (const s of ["situation", "goals", "income", "bills", "spending", "personal", "debts"] as SetupStep[]) await w.as((tx, c) => saveSetupStep(tx, c, s, { ...emptyAnswers(), ...answers }, today));
  await w.as((tx, c) => finishSetup(tx, c, today));
  return w;
}
async function spend(tenant: string, category: string | null, day: string, cents: number) {
  const [a] = await db.owner`INSERT INTO accounts (tenant_id, name) VALUES (${tenant}, ${`Checking ${Math.random()}`}) RETURNING id`;
  const [c] = category ? await db.owner`SELECT id FROM categories WHERE tenant_id = ${tenant} AND name = ${category}` : [null];
  await db.owner`INSERT INTO transactions (tenant_id, account_id, posted_date, amount_cents, payee, category_id, fingerprint, source)
    VALUES (${tenant}, ${a!.id as string}, ${day}, ${-cents}, 'Shop', ${(c?.id as string | undefined) ?? null}, ${`fp-${Math.random()}`}, 'manual')`;
}

beforeAll(async () => {
  db = await testDatabase();
  owner = (await signUp(db.app, { email: "owner@dash.test", name: "Owner", password: "a long test password" }))!;
}, 60_000);
afterAll(async () => {
  await db?.close();
});

describe("a household's dashboard", () => {
  it("starts empty, and says so", async () => {
    const d = (await (await workspace("personal", "free")).look())!;
    expect(d).toMatchObject({ isNew: true, hasPlan: false, saved: null, debt: null, bills: null, spending: null, cash: null, short: null });
  });

  it("covers every bill through next month when cash lasts, on Free too", async () => {
    const d = (await (await household("free")).look())!;
    expect(d).toMatchObject({ isNew: false, hasPlan: true, canForecast: true, short: null, cash: { amountCents: 150_000n, fresh: true } });
    // Visa on the 20th of both months, and rent on December 1.
    expect(d.bills).toEqual({
      through: "2026-12-31",
      bills: [
        { name: "Visa", dueOn: "2026-11-20", amountCents: 9_000n, covered: true },
        { name: "Rent", dueOn: "2026-12-01", amountCents: 160_000n, covered: true },
        { name: "Visa", dueOn: "2026-12-20", amountCents: 9_000n, covered: true },
      ],
    });
    expect(d.saved).toMatchObject({ savedCents: 10_000n, targetCents: 60_000n, monthCents: 0n });
  });

  it("names the day cash runs short and leaves that bill and later ones uncovered", async () => {
    const w = await household();
    await w.as((tx, c) => setCashOnHand(tx, c, -400_000n, today));
    const d = (await w.look())!;
    expect(d.short).toMatchObject({ on: today, days: 0, holdCovers: false });
    expect(d.short!.lowCents).toBeLessThan(0n);
    expect(d.bills!.bills.every((b) => !b.covered)).toBe(true);
  });

  it("asks for cash again after two weeks", async () => {
    const w = await household();
    expect((await w.look("2026-11-24"))!.cash!.fresh).toBe(true);
    expect((await w.look("2026-11-25"))!.cash!.fresh).toBe(false);
  });

  it("counts what goes into savings this month, and nothing past a goal's target", async () => {
    const w = await workspace("personal", "free");
    const a = await w.as((tx, c) => createGoal(tx, c, { name: "Trip", targetCents: 100_000n, alreadySavedCents: 20_000n }, "2026-10-01"));
    await w.as((tx, c) => createGoal(tx, c, { name: "Bike", targetCents: 30_000n, alreadySavedCents: 40_000n }, "2026-10-01"));
    await w.as((tx, c) => adjustGoal(tx, c, a, 5_000n, "2026-10-15", null));
    await w.as((tx, c) => adjustGoal(tx, c, a, 7_500n, "2026-11-05", null));
    expect((await w.look())!.saved).toMatchObject({ savedCents: 72_500n, countedCents: 62_500n, targetCents: 130_000n, monthCents: 7_500n });
  });

  it("counts debt paid down, but never a balance typed wrong and fixed the same day", async () => {
    const w = await workspace("personal", "free");
    const add = (name: string, balanceCents: bigint) => w.as((tx, c) => addDebt(tx, c, { name, kind: "credit_card", balanceCents, rateMilliPct: 20_000, minimumCents: 5_000n, dueOn: "2026-11-20" }, today));
    const visa = await add("Visa", 4_200_000n);
    await w.as((tx, c) => updateDebtBalance(tx, c, visa, 420_000n, today));
    expect((await w.look())!.debt).toMatchObject({ paidCents: 0n, startCents: 420_000n });
    await w.as((tx, c) => updateDebtBalance(tx, c, visa, 294_000n, "2026-12-10"));
    const store = await add("Store card", 64_000n);
    await w.as((tx, c) => closeDebt(tx, c, store, "paid", "2026-12-10"));
    const gone = await add("Not mine", 99_000n);
    await w.as((tx, c) => closeDebt(tx, c, gone, "stopped", "2026-12-10"));
    const d = (await w.look("2026-12-11"))!.debt!;
    expect(d).toMatchObject({ paidCents: 190_000n, startCents: 484_000n });
    expect(d.debts.map((x) => [x.name, x.paidOff])).toEqual([["Visa", false], ["Store card", true]]);
    // Borrowing more is never shown as less than nothing.
    await w.as((tx, c) => updateDebtBalance(tx, c, visa, 900_000n, "2026-12-12"));
    expect((await w.look("2026-12-12"))!.debt!.paidCents).toBe(0n);
  });

  it("compares this month's spending with the plan, or last month's until this one has any", async () => {
    const w = await household();
    expect((await w.look())!.spending).toBeNull();
    await spend(w.id, "Groceries", "2026-11-04", 41_260);
    await spend(w.id, "Dining", "2026-11-05", 23_820);
    await spend(w.id, null, "2026-11-06", 1_000);
    const s = (await w.look())!.spending!;
    expect(s).toMatchObject({ month: "2026-11", current: true, daysLeft: 20, uncategorized: 1 });
    expect(s.rows).toEqual(expect.arrayContaining([
      { name: "Groceries", plannedCents: 60_000n, actualCents: 41_260n },
      { name: "Dining", plannedCents: 20_000n, actualCents: 23_820n },
    ]));
    expect((await w.look("2026-12-02"))!.spending).toMatchObject({ month: "2026-11", current: false, daysLeft: 0 });
  });
});

describe("a business dashboard", () => {
  it("needs a business plan", async () => {
    expect(await (await workspace("business", "free")).look()).toBeNull();
    expect(await (await workspace("business", "business_paid")).look()).toMatchObject({ business: true, isNew: true, books: null });
  });

  it("compares the books with the plan through the last month loaded", async () => {
    const w = await workspace("business", "business_paid");
    const { budgetId: id, entityId } = await w.as((tx, c) => createBusinessBudget(tx, c, { entityName: "Green Yards LLC", year: 2026, divisions: [{ name: "Work", salesCents: 12_000_000n }] }));
    const acct = async (name: string, type: string, n: string) => (await db.owner`INSERT INTO ledger_accounts (tenant_id, entity_id, account_number, name, type) VALUES (${w.id}, ${entityId}, ${n}, ${name}, ${type}) RETURNING id`)[0]!.id as string;
    const [sales, fuel, insurance] = [await acct("Sales", "income", "4000"), await acct("Fuel", "expense", "6000"), await acct("Insurance", "expense", "6100")];
    const post = (account: string, month: string, net: number) => db.owner`INSERT INTO ledger_monthly_totals (tenant_id, entity_id, account_id, month, net_cents, posting_count) VALUES (${w.id}, ${entityId}, ${account}, ${`${month}-01`}, ${net}, 1)`;
    for (const [m, s, f] of [["2026-01", 900_000, 110_000], ["2026-02", 1_300_000, 120_000]] as const) {
      await post(sales, m, -s);
      await post(fuel, m, f);
    }
    await post(insurance, "2026-01", 480_000);
    await post(sales, "2026-11", -5_000_000); // this month is not over: not counted
    let position = 0;
    const line = async (name: string, cents: number, account: string | null, freq: string | null, next: string | null) => {
      const [l] = await db.owner`INSERT INTO budget_overhead_lines (tenant_id, budget_id, name, kind, position, amount_cents, pay_frequency, next_on) VALUES (${w.id}, ${id}, ${name}, 'expense', ${++position}, ${cents}, ${freq}, ${next}) RETURNING id`;
      if (account) await db.owner`INSERT INTO budget_account_maps (tenant_id, budget_id, account_id, target, target_id) VALUES (${w.id}, ${id}, ${account}, 'overhead_line', ${l!.id as string})`;
    };
    await line("Fuel", 1_200_000, fuel, "monthly", "2026-12-01");
    await line("Insurance", 480_000, insurance, "yearly", "2027-01-15"); // paid once, in January: not over
    await line("Not in the books", 100_000, null, null, null);
    const d = (await w.look())!;
    expect(d.books).toMatchObject({ budgetId: id, through: "2026-02", salesCents: 2_200_000n, planSalesCents: 2_000_000n });
    expect(d.books!.overhead).toEqual([
      { name: "Fuel", plannedCents: 200_000n, actualCents: 230_000n },
      { name: "Insurance", plannedCents: 480_000n, actualCents: 480_000n },
    ]);
  });
});
