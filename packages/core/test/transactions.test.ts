import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withTenant, type Tx } from "@livingbudget/db";
import { testDatabase, type TestDb } from "@livingbudget/db/testing";
import {
  addTransaction,
  callerIn,
  createTenant,
  deleteTransaction,
  editTransaction,
  monthTransactions,
  setTransactionNote,
  signUp,
  splitTransaction,
  unsplitTransaction,
  type Caller,
} from "../src/index.js";

// Add, edit, remove and split transactions. Splits keep every sum right (the parts are rows),
// keep the original's fingerprint, and undo cleanly. Made up data.

let db: TestDb;
let owner: string, viewer: string, home: string, acct: string, groceries: string, home_goods: string;
const as = <T>(userId: string, fn: (tx: Tx, c: Caller) => Promise<T>) =>
  withTenant(db.app, { userId, tenantId: home }, async (tx) => fn(tx, await callerIn(tx, userId, home)));
const total = async () => BigInt((await db.owner`SELECT coalesce(sum(amount_cents), 0)::bigint AS s FROM transactions WHERE tenant_id = ${home}`)[0]!.s as bigint);
const byCat = async () =>
  Object.fromEntries((await db.owner`SELECT coalesce(category_id::text, 'none') AS c, sum(amount_cents)::bigint AS s FROM transactions WHERE tenant_id = ${home} GROUP BY 1`).map((r) => [r.c, r.s]));

beforeAll(async () => {
  db = await testDatabase();
  owner = (await signUp(db.app, { email: "owner@txn.test", name: "Pat", password: "a long test password" }))!;
  viewer = (await signUp(db.app, { email: "viewer@txn.test", name: null, password: "a long test password" }))!;
  home = await createTenant(db.app, owner, { mode: "personal", name: "Home", acceptTerms: true });
  await db.owner`INSERT INTO user_tenant_memberships (user_id, tenant_id, role) VALUES (${viewer}, ${home}, 'viewer')`;
  acct = (await db.owner`INSERT INTO accounts (tenant_id, name) VALUES (${home}, 'Checking') RETURNING id`)[0]!.id as string;
  groceries = (await db.owner`INSERT INTO categories (tenant_id, name, kind) VALUES (${home}, 'Groceries', 'variable') RETURNING id`)[0]!.id as string;
  home_goods = (await db.owner`INSERT INTO categories (tenant_id, name, kind) VALUES (${home}, 'Home goods', 'variable') RETURNING id`)[0]!.id as string;
}, 60_000);

afterAll(async () => {
  await db?.close();
});

let cash: string;
describe("typed-in transactions", () => {
  it("adds one, and viewers may not", async () => {
    cash = await as(owner, (tx, c) => addTransaction(tx, c, { accountId: acct, date: "2026-12-10", payee: "Farmers Market", amountCents: -2500n, categoryId: groceries, note: "cash" }));
    const rows = await as(owner, (tx) => monthTransactions(tx, "2026-12"));
    expect(rows[0]).toMatchObject({ payee: "Farmers Market", amount_cents: -2500n, category_id: groceries, source: "manual", note: "cash" });
    await expect(as(viewer, (tx, c) => addTransaction(tx, c, { accountId: acct, date: "2026-12-10", payee: "X", amountCents: -1n }))).rejects.toThrow(/Viewers/);
    await expect(as(owner, (tx, c) => addTransaction(tx, c, { accountId: acct, date: "2026-12-10", payee: "X", amountCents: 0n }))).rejects.toThrow(/amount/);
  });

  it("edits and removes a typed-in one, but not a bank one", async () => {
    await as(owner, (tx, c) => editTransaction(tx, c, cash, { accountId: acct, date: "2026-12-11", payee: "Market", amountCents: -3000n, categoryId: groceries }));
    expect(await total()).toBe(-3000n);
    const [bank] = await db.owner`INSERT INTO transactions (tenant_id, account_id, posted_date, amount_cents, payee, normalized_payee, fingerprint, source, source_ref)
      VALUES (${home}, ${acct}, '2026-12-12', -12000, 'MEGA MART', 'mega mart', 'plaid:abc', 'plaid', 'abc') RETURNING id`;
    await expect(as(owner, (tx, c) => editTransaction(tx, c, bank!.id as string, { accountId: acct, date: "2026-12-12", payee: "X", amountCents: -1n }))).rejects.toThrow(/Only a transaction you added/);
    await expect(as(owner, (tx, c) => deleteTransaction(tx, c, bank!.id as string))).rejects.toThrow(/Only a transaction you added/);
    await as(owner, (tx, c) => setTransactionNote(tx, c, bank!.id as string, "big shop"));
    await as(owner, (tx, c) => deleteTransaction(tx, c, cash));
    expect(await total()).toBe(-12000n);
  });
});

describe("splits", () => {
  let mart: string;
  it("splits a bank transaction into parts that add up, keeping the totals", async () => {
    mart = (await db.owner`SELECT id FROM transactions WHERE fingerprint = 'plaid:abc'`)[0]!.id as string;
    await expect(as(owner, (tx, c) => splitTransaction(tx, c, mart, [{ categoryId: groceries, amountCents: 8000n }, { categoryId: home_goods, amountCents: 3000n }]))).rejects.toThrow(/\$110\.00, not \$120\.00/);
    await as(owner, (tx, c) => splitTransaction(tx, c, mart, [{ categoryId: groceries, amountCents: 8000n }, { categoryId: home_goods, amountCents: 4000n }]));
    expect(await total()).toBe(-12000n);
    expect(await byCat()).toEqual({ [groceries]: -8000n, [home_goods]: -4000n });
    const [orig] = await db.owner`SELECT fingerprint, amount_cents, split_total_cents FROM transactions WHERE id = ${mart}`;
    expect(orig).toMatchObject({ fingerprint: "plaid:abc", amount_cents: -8000n, split_total_cents: -12000n });
    const [part] = await db.owner`SELECT id FROM transactions WHERE split_of = ${mart}`;
    await expect(as(owner, (tx, c) => splitTransaction(tx, c, part!.id as string, []))).rejects.toThrow(/part of a split/);
  });

  it("re-splits, follows a bank change on the first part, and undoes", async () => {
    await as(owner, (tx, c) => splitTransaction(tx, c, mart, [{ categoryId: groceries, amountCents: 6000n }, { categoryId: home_goods, amountCents: 5000n }, { categoryId: null, amountCents: 1000n }]));
    expect(await byCat()).toEqual({ [groceries]: -6000n, [home_goods]: -5000n, none: -1000n });
    // A bank change of the whole (as the sync writes it): the difference lands on the first part.
    await withTenant(db.app, { tenantId: home }, (tx) => tx`UPDATE transactions SET
      amount_cents = CASE WHEN split_total_cents IS NULL THEN -12500::bigint ELSE amount_cents + (-12500::bigint - split_total_cents) END,
      split_total_cents = CASE WHEN split_total_cents IS NULL THEN NULL ELSE -12500::bigint END WHERE id = ${mart}`);
    expect(await total()).toBe(-12500n);
    await as(owner, (tx, c) => unsplitTransaction(tx, c, mart));
    expect(await byCat()).toEqual({ [groceries]: -12500n });
    expect((await db.owner`SELECT count(*)::int AS n FROM transactions WHERE tenant_id = ${home}`)[0]!.n).toBe(1);
    await expect(as(owner, (tx, c) => unsplitTransaction(tx, c, mart))).rejects.toThrow(/not split/);
  });

  it("removing a split bank row (bank says it is gone) takes its parts too", async () => {
    await as(owner, (tx, c) => splitTransaction(tx, c, mart, [{ categoryId: groceries, amountCents: 500n }, { categoryId: home_goods, amountCents: 12000n }]));
    await withTenant(db.app, { tenantId: home }, (tx) => tx`SELECT lb_remove_synced_transactions(${acct}, ${["abc"]}::text[])`);
    expect(await total()).toBe(0n);
  });
});
