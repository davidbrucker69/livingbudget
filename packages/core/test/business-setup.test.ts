import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withTenant, type Tx } from "@livingbudget/db";
import { testDatabase, type TestDb } from "@livingbudget/db/testing";
import type { LedgerMonth } from "@livingbudget/ingest";
import {
  applyBusinessFix,
  businessCheck,
  businessForecastView,
  businessNumbers,
  businessStepsFor,
  businessTotals,
  callerIn,
  createTenant,
  emptyBusinessAnswers,
  exportTenantData,
  finishBusinessSetup,
  importBooks,
  listDebts,
  listGoals,
  myWhys,
  numbersFromAnswers,
  openBusinessSetup,
  payoffView,
  runBusinessCheckup,
  saveBusinessStep,
  setBusinessCash,
  setupCompany,
  setupFromBooks,
  signUp,
  startBusinessSetup,
  startSetup,
  type BusinessAnswers,
  type BusinessFix,
  type BusinessStep,
  type Caller,
} from "../src/index.js";

// The guided setup for a business end to end on a real database. Made up companies.

let db: TestDb;
let owner: string, partner: string;
const today = "2026-11-10";
const inside = <T>(tenantId: string, userId: string, fn: (tx: Tx, c: Caller) => Promise<T>) => withTenant(db.app, { userId, tenantId }, async (tx) => fn(tx, await callerIn(tx, userId, tenantId)));

async function company(name: string, plan = "business_paid") {
  const id = await createTenant(db.app, owner, { mode: "business", name, acceptTerms: true });
  await db.owner`UPDATE entitlements SET plan = ${plan} WHERE tenant_id = ${id}`;
  const as = <T>(fn: (tx: Tx, c: Caller) => Promise<T>) => inside(id, owner, fn);
  return {
    id,
    as,
    begin: (day = today) => as((tx, c) => startBusinessSetup(tx, c, day)),
    save: (step: BusinessStep, patch: Partial<BusinessAnswers>, day = today) => as((tx, c) => saveBusinessStep(tx, c, step, patch, day)),
    fix: (f: BusinessFix) => as((tx, c) => applyBusinessFix(tx, c, f, today)),
    answers: () => as(async (tx, c) => (await openBusinessSetup(tx, c))!.answers),
    finish: (day = today) => as((tx, c) => finishBusinessSetup(tx, c, day)),
  };
}
/** What each step sends, as the form does. */
const FIELDS: [BusinessStep, (keyof BusinessAnswers)[]][] = [
  ["situation", ["situations", "company"]],
  ["goals", ["goals"]],
  ["sales", ["divisions", "jobEquipment", "rentals", "season", "months"]],
  ["crew", ["crew", "burden", "crewFollows", "payrollFrequency", "payrollNext"]],
  ["overhead", ["overhead"]],
  ["owner", ["owner", "targetMargin"]],
  ["cash", ["cash", "customerDays", "vendorDays", "receivable", "payable", "tax"]],
  ["debts", ["debts", "order", "extra"]],
  ["changes", ["changes"]],
];
const only = (step: BusinessStep, a: Partial<BusinessAnswers>) => Object.fromEntries((FIELDS.find(([s]) => s === step)?.[1] ?? []).filter((k) => k in a).map((k) => [k, a[k]])) as Partial<BusinessAnswers>;

// Sales 480,000; job costs 120,000 + 24,000; crew 2 x 2,080 x $25.00 = 104,000 + 10% = 114,400;
// overhead rent 24,000 + marketing 12,000 + office 30,000 + 10% = 69,000; owner 60,000 on draws.
const landscaper: Partial<BusinessAnswers> = {
  situations: ["growing", "debt"],
  company: "Green Yards LLC",
  goals: [
    { key: "a", ref: null, kind: "savings", name: "Slow season cushion", why: "So February is not scary.", target: "1200000", date: "2027-10-31", saved: "0" },
    { key: "b", ref: null, kind: "steady", name: "", why: "Payroll every other Friday.", target: "0", date: "", saved: "0" },
  ],
  divisions: [
    { ref: null, name: "Installs", sales: "30000000", materials: "10000000", subs: "2000000" },
    { ref: null, name: "Maintenance", sales: "18000000", materials: "2000000", subs: "" },
  ],
  jobEquipment: "400000",
  crew: [{ ref: null, name: "Crew member", payType: "hourly", count: 2, hours: 2080, rate: "2500" }],
  burden: "10%",
  payrollFrequency: "biweekly",
  payrollNext: "2026-11-13",
  overhead: [
    { ref: null, name: "Rent", kind: "expense", amount: "200000", frequency: "monthly", nextOn: "2026-12-01", flexible: false, accounts: [] },
    { ref: null, name: "Marketing", kind: "expense", amount: "100000", frequency: "monthly", nextOn: "", flexible: true, accounts: [] },
    { ref: null, name: "Office wages", kind: "wage", amount: "3000000", frequency: "yearly", nextOn: "", flexible: false, accounts: [] },
  ],
  owner: { ref: null, amount: "500000", frequency: "monthly", nextOn: "", onPayroll: false, accounts: [] },
  targetMargin: "15",
  cash: "2500000",
  customerDays: 30,
  vendorDays: 30,
  receivable: "3500000",
  payable: "900000",
  tax: { amount: "500000", frequency: "federal", nextOn: "" },
  debts: [{ ref: null, name: "Truck loan", kind: "equipment", balance: "2400000", rate: 7_500, minimum: "60000", dueOn: "2026-11-20", pastDue: false }],
  extra: "20000",
  changes: [{ ref: null, name: "Second truck", amount: "-90000", startsOn: "2027-03-01", endsOn: "", once: false }],
};
async function fill(co: Awaited<ReturnType<typeof company>>, answers: Partial<BusinessAnswers> = landscaper, day = today) {
  for (const [s] of FIELDS) await co.save(s, only(s, answers), day);
}

beforeAll(async () => {
  db = await testDatabase();
  owner = (await signUp(db.app, { email: "owner@biz-setup.test", name: "Owner", password: "a long test password" }))!;
  partner = (await signUp(db.app, { email: "partner@biz-setup.test", name: "Partner", password: "a long test password" }))!;
}, 60_000);
afterAll(async () => {
  await db?.close();
});

describe("the business draft", () => {
  it("is for businesses on a business plan, and changes nothing until it is finished", async () => {
    const co = await company("Draft Co");
    const free = await company("Free Co", "free");
    await expect(free.begin()).rejects.toThrow();
    await expect(co.as((tx, c) => startSetup(tx, c, today))).rejects.toThrow();
    const home = await createTenant(db.app, owner, { mode: "personal", name: "Home", acceptTerms: true });
    await db.owner`UPDATE entitlements SET plan = 'business_paid' WHERE tenant_id = ${home}`;
    await expect(inside(home, owner, (tx, c) => startBusinessSetup(tx, c, today))).rejects.toThrow();

    expect((await co.begin()).answers.company).toBe("Draft Co");
    await fill(co);
    expect((await co.answers()).burden).toBe("10");
    for (const t of ["legal_entities", "budgets", "debts", "categories", "commitments", "savings_goals", "business_cash_plans"]) expect(await db.owner`SELECT 1 FROM ${db.owner(t)} WHERE tenant_id = ${co.id}`, t).toHaveLength(0);
  });

  it("asks what is changing only when something is", () => {
    const a = emptyBusinessAnswers();
    expect(businessStepsFor({ ...a, situations: ["seasonal"] })).not.toContain("changes");
    expect(businessStepsFor({ ...a, situations: ["growing"] })).toContain("changes");
  });

  it("refuses answers that would not make sense", async () => {
    const co = await company("Checks Co");
    await co.begin();
    await expect(co.save("situation", { situations: [] })).rejects.toThrow(/at least one/);
    await expect(co.save("sales", { divisions: [] })).rejects.toThrow(/at least one kind of work/);
    await expect(co.save("sales", { divisions: [{ ref: null, name: "Work", sales: "", materials: "", subs: "" }] })).rejects.toThrow(/sales you plan/);
    await expect(co.save("sales", { ...landscaper, season: "months", months: Array.from({ length: 12 }, () => "") })).rejects.toThrow(/month by month/);
    await expect(co.save("crew", { crew: [{ ...landscaper.crew![0]!, hours: 0 }] })).rejects.toThrow(/2,080/);
    await expect(co.save("crew", { ...landscaper, burden: "abc" })).rejects.toThrow(/percent of wages/);
    await expect(co.save("overhead", { overhead: [{ ...landscaper.overhead![0]!, name: "Owner pay" }] })).rejects.toThrow(/used twice/);
    await expect(co.save("owner", {})).rejects.toThrow(/yourself/);
    await expect(co.save("owner", { ...landscaper, targetMargin: "100" })).rejects.toThrow(/percent of sales/);
    await expect(co.save("cash", { ...landscaper, customerDays: 12 })).rejects.toThrow(/how long/);
  });
});

describe("the math", () => {
  const a: BusinessAnswers = { ...emptyBusinessAnswers(), ...landscaper, burden: "10" } as BusinessAnswers;
  it("adds up the year, with payroll taxes on wages and not on an owner's draws", () => {
    expect(businessTotals(numbersFromAnswers(a, today))).toMatchObject({
      salesCents: 48_000_000n, jobCostsCents: 14_400_000n, crewCents: 11_440_000n, overheadCents: 6_900_000n, ownerCents: 6_000_000n, profitCents: 9_260_000n, marginPercent: "19.3", taxCents: 2_000_000n,
    });
    expect(businessTotals(numbersFromAnswers({ ...a, owner: { ...a.owner, onPayroll: true } }, today)).ownerCents).toBe(6_600_000n);
  });
  it("has the same cash before and after it is saved", async () => {
    const co = await company("Same Co");
    await co.begin();
    await fill(co);
    const before = await co.as(async (tx, c) => businessCheck(c, (await openBusinessSetup(tx, c))!.answers, today));
    const { budgetId } = await co.finish();
    const after = await co.as((tx, c) => businessForecastView(tx, c, today));
    const cash = (rows: typeof after.plan) => rows.map((m) => [m.month, m.endCashCents, m.lowCents, m.groups]);
    expect(cash(after.plan)).toEqual(cash(before.forecast));
    expect(after.plan).toHaveLength(13);
    expect(after.low!.cents).toBe(before.low.cents);
    expect(after.sooner).toEqual(before.sooner);
    expect(after.sooner!.days).toBe(15);
    // January holds a federal tax date; every month holds the truck payment.
    expect(after.plan.find((m) => m.month === "2027-01")!.groups.tax).toBe(500_000n);
    expect(after.plan.find((m) => m.month === "2027-02")!.groups.tax ?? 0n).toBe(0n);
    expect(await co.as(async (tx) => businessTotals((await businessNumbers(tx, budgetId))!).profitCents)).toBe(9_260_000n);
  });
});

describe("when it does not fit", () => {
  it("offers prices, trims, goals and extra payments, and never the owner's pay", async () => {
    const co = await company("Tight Co");
    await co.begin();
    await fill(co, { ...landscaper, divisions: [{ ref: null, name: "Installs", sales: "38000000", materials: "14000000", subs: "" }], jobEquipment: "", debts: [], extra: "0", changes: [] });
    const look = () => co.as(async (tx, c) => businessCheck(c, (await openBusinessSetup(tx, c))!.answers, today));
    const c1 = await look();
    expect(c1.reality.fits).toBe(false);
    expect(c1.reality.trims.map((t) => t.id)).toEqual(["Marketing"]);
    await expect(co.finish()).rejects.toThrow(/spends more/);
    await co.fix({ how: "trims" });
    expect((await co.answers()).overhead[1]!.amount).toBe("80000"); // 20% off, the most a trim takes
    expect((await co.answers()).owner.amount).toBe("500000");
    const c2 = await look();
    expect(c2.reality.leftCents).toBe(c1.reality.leftCents + 20_000n);
    await co.fix({ how: "prices" });
    expect((await look()).reality.fits).toBe(true);
    await expect(co.fix({ how: "prices" })).rejects.toThrow(/changed/);
    // They asked to keep 15%; the rise that gets there does.
    expect((await look()).riseToTarget).not.toBeNull();
    await co.fix({ how: "target" });
    const done = await look();
    expect(done.riseToTarget).toBeNull();
    expect(Number(done.totals.marginPercent)).toBeGreaterThanOrEqual(15);
    await co.finish();
  });
  it("lets the owner keep a plan that is over, until something changes", async () => {
    const co = await company("Keep Co");
    await co.begin();
    await fill(co, { ...landscaper, divisions: [{ ref: null, name: "Installs", sales: "100000", materials: "", subs: "" }] });
    await co.fix({ how: "keep" });
    expect((await co.answers()).keepAnyway).toBe(true);
    await co.save("overhead", {});
    expect((await co.answers()).keepAnyway).toBe(false);
    await co.fix({ how: "keep" });
    await co.finish();
  });
});

describe("finishing", () => {
  it("writes the plan, debts, goals and whys, and a second run edits them in place", async () => {
    const co = await company("Green Yards");
    await db.owner`INSERT INTO user_tenant_memberships (user_id, tenant_id, role) VALUES (${partner}, ${co.id}, 'editor')`;
    await co.begin();
    await fill(co);
    const { budgetId } = await co.finish();
    const lines = () => db.owner`SELECT id, name, amount_cents, owner_pay, active FROM budget_overhead_lines WHERE budget_id = ${budgetId} ORDER BY position`;
    const first = await lines();
    expect(first.map((l) => [l.name, l.amount_cents, l.owner_pay])).toEqual([["Rent", 2_400_000n, false], ["Marketing", 1_200_000n, false], ["Office wages", 3_000_000n, false], ["Owner pay", 6_000_000n, true]]);
    expect(await co.as(listDebts)).toMatchObject([{ name: "Truck loan", kind: "equipment", minimumCents: 60_000n }]);
    expect(await co.as((tx) => listGoals(tx, today))).toMatchObject([{ name: "Slow season cushion", schedule: { amountCents: 109_091n } }]);
    expect((await co.as(myWhys)).map((w) => w.why)).toEqual(["So February is not scary.", "Payroll every other Friday."]);
    expect(await inside(co.id, partner, myWhys)).toEqual([]);
    expect((await co.as((tx, c) => payoffView(tx, c, today))).chosen.payoffMonth).not.toBeNull();

    const again = (await co.begin()).answers;
    expect(again).toMatchObject({ company: "Green Yards LLC", burden: "10", targetMargin: "15", customerDays: 30, receivable: "3500000", cash: "2500000", owner: { amount: "500000", frequency: "monthly" }, crew: [{ hours: 2080, rate: "2500" }] });
    await co.save("situation", { situations: ["growing"] });
    await co.save("overhead", { overhead: again.overhead.filter((o) => o.name !== "Marketing").map((o) => (o.name === "Rent" ? { ...o, amount: "210000" } : o)) });
    await co.save("crew", { crew: [{ ...again.crew[0]!, count: 3 }] });
    expect((await co.finish()).budgetId).toBe(budgetId);
    const second = await lines();
    expect(second.find((l) => l.name === "Rent")).toMatchObject({ id: first[0]!.id, amount_cents: 2_520_000n, active: true });
    expect(second.find((l) => l.name === "Marketing")!.active).toBe(false);
    expect(await db.owner`SELECT headcount FROM budget_labor_lines WHERE budget_id = ${budgetId} AND active`).toEqual([{ headcount: 3 }]);
    expect(await db.owner`SELECT 1 FROM debts WHERE tenant_id = ${co.id} AND status = 'active'`).toHaveLength(1);
  });

  it("plans next year from December on, starting from this year's plan", async () => {
    const co = await company("December Co");
    await co.begin();
    await fill(co);
    const first = await co.finish();
    const later = "2026-12-12";
    await co.begin(later);
    await co.save("situation", { situations: ["growing"] }, later);
    const dated = { ...landscaper.debts![0]!, ref: (await co.answers()).debts[0]!.ref, dueOn: "2026-12-20" };
    await co.save("debts", { debts: [dated] }, later);
    const next = await co.finish(later);
    expect(next.budgetId).not.toBe(first.budgetId);
    const rows = await db.owner`SELECT budget_year, (SELECT count(*)::int FROM budget_overhead_lines l WHERE l.budget_id = b.id AND l.active) AS lines FROM budgets b WHERE tenant_id = ${co.id} ORDER BY budget_year`;
    expect(rows.map((r) => [Number(r.budget_year), r.lines])).toEqual([[2026, 4], [2027, 4]]);
    // Only the latest plan is counted.
    expect((await co.as((tx, c) => businessForecastView(tx, c, later))).companies).toMatchObject([{ budgetId: next.budgetId }]);
  });
});

describe("from the books", () => {
  const book = (account: string, type: LedgerMonth["type"], each: (m: number) => bigint, from = 11, n = 12): LedgerMonth[] =>
    Array.from({ length: n }, (_, i) => {
      const m = ((from - 1 + i) % 12) + 1;
      const y = 2025 + Math.floor((from - 1 + i) / 12);
      const v = each(m);
      return { number: "", account, type, month: `${y}-${String(m).padStart(2, "0")}-01`, netCents: type === "income" ? -v : v } as LedgerMonth;
    });
  const load = (co: Awaited<ReturnType<typeof company>>, months: LedgerMonth[]) =>
    co.as(async (tx, c) => importBooks(tx, c, { entityId: await setupCompany(tx, c), fileName: "pl.csv", months, rejected: 0 }));

  it("fills what is blank, and a checkup then compares the same accounts", async () => {
    const co = await company("Books Co");
    await co.begin();
    await co.save("situation", { situations: ["seasonal"], company: "Books Co" });
    await load(co, [
      ...book("Sales", "income", (m) => (m >= 5 && m <= 8 ? 6_000_000n : 2_000_000n)),
      ...book("Materials", "cost_of_goods_sold", () => 500_000n),
      ...book("Field wages", "cost_of_goods_sold", () => 700_000n),
      ...book("Rent", "expense", () => 200_000n),
      ...book("Office supplies", "expense", () => 10_000n),
      ...book("Officer salary", "expense", () => 400_000n),
    ]);
    expect(await co.as((tx, c) => setupFromBooks(tx, c, today))).toEqual({ filled: true, months: 12 });
    const a = await co.answers();
    expect(a.booksFrom).toEqual({ from: "2025-11-01", to: "2026-10-31" });
    expect(a.divisions).toMatchObject([{ sales: "40000000", materials: "6000000" }]);
    expect(a.crew).toMatchObject([{ payType: "salary", rate: "8400000" }]);
    expect(a.owner).toMatchObject({ amount: "4800000", frequency: "yearly" });
    expect(a.season).toBe("months");
    expect(a.months[0]).toBe("2000000");
    expect(a.months[5]).toBe("6000000");
    for (const [s] of FIELDS) if (s !== "situation") await co.save(s, {});
    const { budgetId } = await co.finish();
    const maps = await db.owner`SELECT l.name, a.name AS account FROM budget_account_maps m JOIN budget_overhead_lines l ON l.id = m.target_id JOIN ledger_accounts a ON a.id = m.account_id WHERE m.budget_id = ${budgetId} ORDER BY l.name`;
    expect(maps.map((m) => [m.name, m.account])).toEqual([["Office supplies", "Office supplies"], ["Owner pay", "Officer salary"], ["Rent", "Rent"]]);
    const checkup = await co.as((tx, c) => runBusinessCheckup(tx, c, budgetId, today));
    expect(checkup.proposals.filter((p) => p.key.startsWith("new"))).toEqual([]);
    // Summer sales bring more in than winter ones.
    const v = await co.as((tx, c) => businessForecastView(tx, c, today));
    const inOf = (m: string) => v.plan.find((x) => x.month === m)!.incomeCents;
    expect(inOf("2027-06")).toBe(6_000_000n);
    expect(inOf("2027-02")).toBe(2_000_000n);
  });

  it("fills nothing from part of a year, and never replaces what was typed", async () => {
    const co = await company("Short Books Co");
    await co.begin();
    await co.save("situation", { situations: ["start"], company: "Short Books Co" });
    await load(co, book("Sales", "income", () => 100_000n, 6, 5));
    expect((await co.as((tx, c) => setupFromBooks(tx, c, today))).filled).toBe(false);
    expect((await co.answers()).divisions).toEqual([]);
    await co.save("overhead", only("overhead", landscaper));
    await load(co, [...book("Sales", "income", () => 100_000n), ...book("Rent", "expense", () => 5_000n)]);
    expect((await co.as((tx, c) => setupFromBooks(tx, c, today))).filled).toBe(true);
    const a = await co.answers();
    expect(a.overhead.map((o) => o.name)).toEqual(["Rent", "Marketing", "Office wages"]);
    expect(a.divisions[0]!.sales).toBe("1200000");
  });
});

describe("the forecast later on", () => {
  it("tries a payment wait without saving it, takes new cash figures, and shows less without the plan", async () => {
    const co = await company("Later Co");
    await co.begin();
    await fill(co);
    await co.finish();
    const view = (attempt = {}) => co.as((tx, c) => businessForecastView(tx, c, today, attempt));
    const saved = await view();
    const slow = await view({ customerDays: 60 });
    expect(slow.low!.cents).toBeLessThan(saved.low!.cents);
    expect((await view()).timing!.customerDays).toBe(30);
    await expect(view({ customerDays: 31 })).rejects.toThrow(/how long/);
    await expect(co.as((tx, c) => setBusinessCash(tx, c, { cashCents: 1n, receivableCents: 5n }, today))).rejects.toThrow(/both/);
    await co.as((tx, c) => setBusinessCash(tx, c, { cashCents: 3_000_000n, receivableCents: 100_000n, payableCents: 0n }, "2026-11-20"));
    expect(await co.as((tx, c) => businessForecastView(tx, c, "2026-11-20"))).toMatchObject({ cash: { amountCents: 3_000_000n }, timing: { receivableCents: 100_000n, payableCents: 0n, owedOn: "2026-11-20" } });
    await db.owner`UPDATE entitlements SET plan = 'plugin_pro' WHERE tenant_id = ${co.id}`;
    expect((await view()).plan).toHaveLength(2);
    await expect(view({ customerDays: 60 })).rejects.toThrow();
  });

  it("is in the account's data export", async () => {
    const co = await company("Export Co");
    await co.begin();
    await fill(co);
    await co.finish();
    expect(JSON.stringify(await co.as((tx, c) => exportTenantData(tx, c)), (_, v) => (typeof v === "bigint" ? String(v) : v))).toContain("business_cash_plans");
  });
});
