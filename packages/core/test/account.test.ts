import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withTenant, type Tx } from "@livingbudget/db";
import { testDatabase, type TestDb } from "@livingbudget/db/testing";
import { NoMailer, seal, type Plaid, type Stripe } from "@livingbudget/connectors";
import {
  acceptProposal,
  activateBudget,
  callerIn,
  closeTenant,
  confirmImport,
  createTenant,
  declineProposal,
  deleteAccount,
  exportMyAccount,
  exportTenantData,
  previewFile,
  resolveSession,
  runPersonalCheckup,
  signIn,
  signUp,
  type Caller,
} from "../src/index.js";

// Export and delete (spec privacy): a full JSON export without secrets, closing a budget with
// billing canceled and banks removed first, and deleting a login. Made up data.

const SEAL = "cd".repeat(32);

class FakeStripe {
  calls: string[] = [];
  fail = false;
  async request(method: string, path: string) {
    this.calls.push(`${method} ${path}`);
    if (this.fail) throw new Error("Stripe 500 api_error");
    return {};
  }
}
class FakePlaid {
  removed: string[] = [];
  async removeItem(tok: string) {
    this.removed.push(tok);
  }
}

let db: TestDb;
let owner: string, partner: string, home: string, side: string, other: string;
let stripe: FakeStripe, plaid: FakePlaid;
const deps = () => ({ stripe: stripe as unknown as Stripe, bank: { plaid: plaid as unknown as Plaid, sealKey: SEAL } });

const as = <T>(userId: string, tenantId: string, fn: (tx: Tx, c: Caller) => Promise<T>) =>
  withTenant(db.app, { userId, tenantId }, async (tx) => fn(tx, await callerIn(tx, userId, tenantId)));

/** A household with budget data in most tables, including the insert-only ones. */
async function fill(tenant: string, userId: string) {
  const ids: Record<string, string> = {};
  await withTenant(db.app, { tenantId: tenant, userId }, async (tx) => {
    const [a] = await tx`INSERT INTO accounts (tenant_id, name) VALUES (${tenant}, 'Checking') RETURNING id`;
    ids.account = a!.id as string;
    for (const [name, kind] of [["Salary", "income"], ["Groceries", "variable"]] as const) {
      const [c] = await tx`INSERT INTO categories (tenant_id, name, kind) VALUES (${tenant}, ${name}, ${kind}) RETURNING id`;
      ids[name] = c!.id as string;
    }
    await tx`INSERT INTO categorization_rules (tenant_id, category_id, payee_contains) VALUES (${tenant}, ${ids.Salary!}, 'acme payroll')`;
    const [b] = await tx`INSERT INTO budgets (tenant_id, mode, budget_year, name) VALUES (${tenant}, 'personal', 2026, 'Home 2026') RETURNING id`;
    ids.budget = b!.id as string;
    for (let m = 1; m <= 12; m++) {
      const month = `2026-${String(m).padStart(2, "0")}-01`;
      await tx`INSERT INTO budget_months (tenant_id, budget_id, month, category_id, planned_cents) VALUES (${tenant}, ${ids.budget!}, ${month}, ${ids.Salary!}, 500000)`;
      await tx`INSERT INTO budget_months (tenant_id, budget_id, month, category_id, planned_cents) VALUES (${tenant}, ${ids.budget!}, ${month}, ${ids.Groceries!}, 40000)`;
    }
    await tx`INSERT INTO connections (tenant_id, provider, item_id, sealed_token, institution, status, created_by)
      VALUES (${tenant}, 'plaid', ${`item-${tenant.slice(0, 8)}`}, ${seal(`access-${tenant.slice(0, 8)}`, "plaid_access_token", SEAL)}, 'Test Bank', 'active', ${userId})`;
  });
  await as(userId, tenant, (tx, c) => activateBudget(tx, c, ids.budget!));
  const rows = ["Date,Description,Amount"];
  for (const m of ["09", "10", "11"]) rows.push(`${m}/01/2026,ACME PAYROLL,5000.00`, `${m}/05/2026,KROGER,-700.00`, `${m}/09/2026,Gym Club,-45.00`);
  const preview = await previewFile("checking.csv", new TextEncoder().encode(rows.join("\n")));
  if (preview.kind !== "table") throw new Error("preview");
  await as(userId, tenant, (tx, c) => confirmImport(tx, c, { accountId: ids.account!, fileName: "checking.csv", preview, map: preview.proposedMap! }));
  const run = await as(userId, tenant, (tx, c) => runPersonalCheckup(tx, c, ids.budget!, "2026-12"));
  const gym = run.proposals.find((p) => p.key.startsWith("new:"));
  if (gym) await as(userId, tenant, (tx, c) => declineProposal(tx, c, gym.id));
  const cat = run.proposals.find((p) => p.key.startsWith("cat:"));
  if (cat) await as(userId, tenant, (tx, c) => acceptProposal(tx, c, cat.id));
  return ids;
}

beforeAll(async () => {
  db = await testDatabase();
  stripe = new FakeStripe();
  plaid = new FakePlaid();
  owner = (await signUp(db.app, { email: "leaving@account.test", name: "Pat", password: "a long test password" }))!;
  partner = (await signUp(db.app, { email: "partner@account.test", name: "Sam", password: "a long test password" }))!;
  home = await createTenant(db.app, owner, { mode: "personal", name: "Home", acceptTerms: true });
  side = await createTenant(db.app, owner, { mode: "personal", name: "Side", acceptTerms: true });
  other = await createTenant(db.app, partner, { mode: "personal", name: "Partner home", acceptTerms: true });
  await db.owner`INSERT INTO user_tenant_memberships (user_id, tenant_id, role) VALUES (${partner}, ${home}, 'co_owner'), (${owner}, ${other}, 'editor')`;
  await fill(home, owner);
  await fill(side, owner);
  await db.owner`INSERT INTO billing_customers (tenant_id, stripe_customer_id) VALUES (${home}, 'cus_Home1')`;
  await db.owner`INSERT INTO subscriptions (tenant_id, stripe_subscription_id, plan, billing_interval, status, stripe_status)
    VALUES (${home}, 'sub_Home1', 'personal_paid', 'month', 'active', 'active')`;
}, 60_000);

afterAll(async () => {
  await db?.close();
});

describe("export", () => {
  it("holds every table with rows and no secrets", async () => {
    const out = (await as(owner, home, (tx, c) => exportTenantData(tx, c))) as { tables: Record<string, Record<string, unknown>[]>; tenant: { name: string } };
    expect(out.tenant.name).toBe("Home");
    for (const t of ["accounts", "categories", "transactions", "budgets", "budget_months", "budget_versions", "proposals", "audit_log", "connections", "categorization_rules"]) {
      expect(out.tables[t]?.length ?? 0, t).toBeGreaterThan(0);
    }
    const text = JSON.stringify(out);
    expect(text).not.toContain("sealed_token");
    expect(text).not.toContain("access-");
    expect(out.tables.sessions).toBeUndefined();
    expect(typeof out.tables.budget_months![0]!.planned_cents).toBe("string");
  });

  it("is for owners and co-owners only", async () => {
    await expect(as(owner, other, (tx, c) => exportTenantData(tx, c))).rejects.toThrow(/owner or co-owner/);
    expect(await as(partner, home, async (tx, c) => Boolean(await exportTenantData(tx, c)))).toBe(true);
  });

  it("exports the login's own record", async () => {
    const me = (await exportMyAccount(db.app, owner)) as { account: { email: string }; memberships: unknown[] };
    expect(me.account.email).toBe("leaving@account.test");
    expect(me.memberships).toHaveLength(3);
  });
});

describe("close a budget", () => {
  it("needs the owner and the right password", async () => {
    await expect(closeTenant(db.app, { userId: owner, tenantId: home }, deps(), "wrong password!!")).rejects.toThrow(/password/);
    await expect(closeTenant(db.app, { userId: partner, tenantId: home }, deps(), "a long test password")).rejects.toThrow(/Only the owner/);
  });

  it("leaves everything in place when billing cannot be canceled", async () => {
    stripe.fail = true;
    await expect(closeTenant(db.app, { userId: owner, tenantId: home }, deps(), "a long test password")).rejects.toThrow(/nothing was closed/);
    stripe.fail = false;
    const [t] = await db.owner`SELECT count(*)::int AS n FROM tenants WHERE id = ${home}`;
    expect(t!.n).toBe(1);
    expect(plaid.removed).toEqual([]);
  });

  it("cancels the plan, removes the bank link, then removes every row of the budget", async () => {
    stripe.calls = [];
    const s = await signIn(db.app, "partner@account.test", "a long test password");
    await db.owner`UPDATE sessions SET tenant_id = ${home} WHERE user_id = ${partner}`;
    await closeTenant(db.app, { userId: owner, tenantId: home }, deps(), "a long test password");
    expect(stripe.calls).toEqual(["DELETE /v1/subscriptions/sub_Home1"]);
    expect(plaid.removed).toEqual([`access-${home.slice(0, 8)}`]);
    const left = await db.owner`SELECT c.table_name::text AS t FROM information_schema.columns c
      JOIN information_schema.tables tb ON tb.table_name = c.table_name AND tb.table_schema = c.table_schema AND tb.table_type = 'BASE TABLE'
      WHERE c.table_schema = 'public' AND c.column_name = 'tenant_id' AND c.table_name <> 'closed_tenants'`;
    for (const r of left) {
      const [n] = await db.owner.unsafe(`SELECT count(*)::int AS n FROM "${r.t as string}" WHERE tenant_id = $1`, [home]);
      expect(n!.n, r.t as string).toBe(0);
    }
    const [closed] = await db.owner`SELECT reason FROM closed_tenants WHERE tenant_id = ${home}`;
    expect(closed!.reason).toBe("owner_closed");
    // The partner keeps their own login and session, without the closed budget.
    expect(await resolveSession(db.app, s!.token)).toEqual({ userId: partner, tenantId: null });
    // Insert-only guards are back on for everyone else.
    await expect(db.owner`DELETE FROM audit_log WHERE tenant_id = ${side}`).rejects.toThrow(/cannot be changed/);
  });
});

describe("delete a login", () => {
  it("needs the typed phrase and the password", async () => {
    await expect(deleteAccount(db.app, owner, deps(), new NoMailer(true), { password: "a long test password", confirm: "delete please" })).rejects.toThrow(/Type DELETE/);
    await expect(deleteAccount(db.app, owner, deps(), new NoMailer(true), { password: "not the password", confirm: "DELETE" })).rejects.toThrow(/password/);
  });

  it("closes owned budgets, leaves the rest, scrubs the login and frees the email", async () => {
    const m = new NoMailer(true);
    const s = await signIn(db.app, "leaving@account.test", "a long test password");
    expect(await deleteAccount(db.app, owner, deps(), m, { password: "a long test password", confirm: " DELETE " })).toBe(1);
    expect(m.outbox[0]!.to).toBe("leaving@account.test");
    expect(m.outbox[0]!.text).toContain("Patent pending");
    const [t] = await db.owner`SELECT count(*)::int AS n FROM tenants WHERE id = ${side}`;
    expect(t!.n).toBe(0);
    const [u] = await db.owner`SELECT email::text AS email, name, password_hash, deleted_at FROM users WHERE id = ${owner}`;
    expect(u!.email).toBe(`deleted-${owner}@deleted.invalid`);
    expect(u!.name).toBeNull();
    expect(u!.password_hash).toBeNull();
    expect(u!.deleted_at).not.toBeNull();
    expect(await resolveSession(db.app, s!.token)).toBeNull();
    expect(await signIn(db.app, "leaving@account.test", "a long test password")).toBeNull();
    const [mem] = await db.owner`SELECT active FROM user_tenant_memberships WHERE user_id = ${owner} AND tenant_id = ${other}`;
    expect(mem!.active).toBe(false);
    // The partner's own budget is untouched, and the email can sign up again.
    const [p] = await db.owner`SELECT count(*)::int AS n FROM tenants WHERE id = ${other}`;
    expect(p!.n).toBe(1);
    expect(await signUp(db.app, { email: "leaving@account.test", name: null, password: "a long test password" })).not.toBeNull();
  });
});
