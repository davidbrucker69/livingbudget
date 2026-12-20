import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withTenant, type Tx } from "@livingbudget/db";
import { testDatabase, type TestDb } from "@livingbudget/db/testing";
import { addRule, applyRules, callerIn, categorizeTransaction, createTenant, fromStored, listRules, moveRule, pendingRuleMatches, removeRule, signUp, toStored, updateRule, type Caller } from "../src/index.js";

// Auto-categorize rules: list in order, add, change, move, remove, and run over transactions
// with no category (never over one a person set). Made up data.

let db: TestDb;
let owner: string, viewer: string, home: string, acct: string, card: string;
const cat: Record<string, string> = {};
const as = <T>(userId: string, fn: (tx: Tx, c: Caller) => Promise<T>) =>
  withTenant(db.app, { userId, tenantId: home }, async (tx) => fn(tx, await callerIn(tx, userId, home)));
async function txn(payee: string, cents: number, account = acct, category: string | null = null) {
  const [r] = await db.owner`INSERT INTO transactions (tenant_id, account_id, posted_date, amount_cents, payee, normalized_payee, category_id, fingerprint, source)
    VALUES (${home}, ${account}, '2026-12-10', ${cents}, ${payee}, ${payee.toLowerCase()}, ${category}, ${`fp-${Math.random()}`}, 'manual') RETURNING id`;
  return r!.id as string;
}
const catOf = async (id: string) => ((await db.owner`SELECT category_id FROM transactions WHERE id = ${id}`)[0]!.category_id as string | null) ?? null;

beforeAll(async () => {
  db = await testDatabase();
  owner = (await signUp(db.app, { email: "owner@rules.test", name: "Pat", password: "a long test password" }))!;
  viewer = (await signUp(db.app, { email: "viewer@rules.test", name: null, password: "a long test password" }))!;
  home = await createTenant(db.app, owner, { mode: "personal", name: "Home", acceptTerms: true });
  await db.owner`INSERT INTO user_tenant_memberships (user_id, tenant_id, role) VALUES (${viewer}, ${home}, 'viewer')`;
  acct = (await db.owner`INSERT INTO accounts (tenant_id, name) VALUES (${home}, 'Checking') RETURNING id`)[0]!.id as string;
  card = (await db.owner`INSERT INTO accounts (tenant_id, name, type) VALUES (${home}, 'Card', 'credit_card') RETURNING id`)[0]!.id as string;
  for (const [n, k] of [["Groceries", "variable"], ["Dining", "variable"], ["Salary", "income"], ["Big buys", "variable"]] as const)
    cat[n] = (await db.owner`INSERT INTO categories (tenant_id, name, kind) VALUES (${home}, ${n}, ${k}) RETURNING id`)[0]!.id as string;
}, 60_000);

afterAll(async () => {
  await db?.close();
});

describe("amount terms", () => {
  it("stores money out as negative bounds and reads them back", () => {
    expect(toStored("out", 5000n, 20000n)).toEqual({ amountMin: -20000n, amountMax: -5000n });
    expect(toStored("out", null, null)).toEqual({ amountMin: null, amountMax: -1n });
    expect(toStored("in", null, 100n)).toEqual({ amountMin: 1n, amountMax: 100n });
    expect(fromStored(-20000n, -5000n)).toEqual({ direction: "out", min: 5000n, max: 20000n });
    expect(fromStored(null, -1n)).toEqual({ direction: "out", min: null, max: null });
    expect(fromStored(1n, null)).toEqual({ direction: "in", min: null, max: null });
    expect(fromStored(null, null)).toEqual({ direction: "any", min: null, max: null });
    expect(() => toStored("any", 1n, null)).toThrow(/money in or money out/);
    expect(() => toStored("out", 5n, 1n)).toThrow(/smallest/);
  });
});

describe("rules", () => {
  it("adds rules in order, and viewers may not", async () => {
    await as(owner, (tx, c) => addRule(tx, c, { categoryId: cat.Groceries!, payeeContains: "Corner Market", direction: "out" }));
    await as(owner, (tx, c) => addRule(tx, c, { categoryId: cat["Big buys"]!, direction: "out", minCents: 50000n, accountId: card }));
    await as(owner, (tx, c) => addRule(tx, c, { categoryId: cat.Salary!, payeeContains: "ACME PAYROLL", direction: "in" }));
    const rules = await as(owner, (tx) => listRules(tx));
    expect(rules.map((r) => [r.category, r.payeeContains, r.direction, r.minCents, r.account])).toEqual([
      ["Groceries", "corner market", "out", null, null],
      ["Big buys", null, "out", 50000n, "Card"],
      ["Salary", "acme payroll", "in", null, null],
    ]);
    await expect(as(viewer, (tx, c) => addRule(tx, c, { categoryId: cat.Groceries!, payeeContains: "x", direction: "any" }))).rejects.toThrow(/Viewers/);
    await expect(as(owner, (tx, c) => addRule(tx, c, { categoryId: cat.Groceries!, direction: "any" }))).rejects.toThrow(/something to match/);
  });

  it("runs over uncategorized transactions only, first matching rule wins", async () => {
    const a = await txn("CORNER MARKET #12", -4500);
    const b = await txn("Corner Market", -60000, card); // rule 1 comes before rule 2
    const big = await txn("TV STORE", -60000, card);
    const small = await txn("TV STORE", -6000, card);
    const pay = await txn("ACME PAYROLL", 300000);
    const refund = await txn("ACME PAYROLL", -100); // money out: the "in" rule does not match
    const mine = await txn("Corner Market", -900, acct, cat.Dining!);
    expect(await as(owner, (tx) => pendingRuleMatches(tx))).toBe(4);
    expect(await as(owner, (tx, c) => applyRules(tx, c))).toBe(4);
    expect([await catOf(a), await catOf(b), await catOf(big), await catOf(small), await catOf(pay), await catOf(refund), await catOf(mine)]).toEqual([
      cat.Groceries, cat.Groceries, cat["Big buys"], null, cat.Salary, null, cat.Dining,
    ]);
    expect(await as(owner, (tx) => pendingRuleMatches(tx))).toBe(0);
  });

  it("moves, changes and removes rules", async () => {
    let rules = await as(owner, (tx) => listRules(tx));
    await as(owner, (tx, c) => moveRule(tx, c, rules[2]!.id, "up"));
    await as(owner, (tx, c) => moveRule(tx, c, rules[0]!.id, "up")); // already first: nothing
    rules = await as(owner, (tx) => listRules(tx));
    expect(rules.map((r) => r.category)).toEqual(["Groceries", "Salary", "Big buys"]);
    expect(rules.map((r) => r.position)).toEqual([1, 2, 3]);
    await as(owner, (tx, c) => updateRule(tx, c, rules[0]!.id, { categoryId: cat.Dining!, payeeContains: "corner market", direction: "any" }));
    await as(owner, (tx, c) => removeRule(tx, c, rules[2]!.id));
    rules = await as(owner, (tx) => listRules(tx));
    expect(rules.map((r) => [r.category, r.direction])).toEqual([["Dining", "any"], ["Salary", "in"]]);
    await expect(as(owner, (tx, c) => removeRule(tx, c, "00000000-0000-0000-0000-000000000000"))).rejects.toThrow(/not found/);
  });

  it("a rule from 'Always for this payee' shows on the list", async () => {
    const t = await txn("Taco Truck", -1200);
    await as(owner, (tx, c) => categorizeTransaction(tx, c, { transactionId: t, categoryId: cat.Dining!, always: true }));
    const rules = await as(owner, (tx) => listRules(tx));
    expect(rules.at(-1)).toMatchObject({ category: "Dining", payeeContains: "taco truck", direction: "any" });
  });
});
