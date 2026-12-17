import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createHash, randomUUID } from "node:crypto";
import { testDatabase, type TestDb } from "../src/testing.js";
import { asUser, withTenant } from "../src/tenant.js";

// The database guarantees behind the spec's invariants: tenant isolation (RLS), insert-only
// versions and audit log, locked commitments, one scheduled review per budget per period,
// de-duplication by fingerprint, and engine amounts that never change on a proposal.

let db: TestDb;
const sha = (s: string) => createHash("sha256").update(s).digest("hex");

async function signUp(email: string) {
  const [row] = await db.app`SELECT lb_sign_up(${email}, 'Made Up', null) AS id`;
  return row!.id as string;
}
async function newTenant(userId: string, mode: "personal" | "business", name: string) {
  return asUser(db.app, userId, async (tx) => {
    const [r] = await tx`SELECT lb_tenant_create(${userId}, ${mode}, ${name}, null) AS id`;
    return r!.id as string;
  });
}

let alice: string, bob: string, tA: string, tB: string;

beforeAll(async () => {
  db = await testDatabase();
  alice = await signUp("alice@example.test");
  bob = await signUp("bob@example.test");
  tA = await newTenant(alice, "personal", "Household A");
  tB = await newTenant(bob, "personal", "Household B");
}, 60_000);

afterAll(async () => {
  await db?.close();
});

let seq = 0;
async function seedPersonal(tenantId: string, userId: string) {
  seq += 1;
  const n = seq;
  return withTenant(db.app, { tenantId, userId }, async (tx) => {
    const [acct] = await tx`INSERT INTO accounts (tenant_id, name) VALUES (${tenantId}, 'Checking') RETURNING id`;
    const [cat] = await tx`INSERT INTO categories (tenant_id, name, kind) VALUES (${tenantId}, ${'Rent ' + n}, 'fixed_bill') RETURNING id`;
    const [b] = await tx`INSERT INTO budgets (tenant_id, mode, budget_year, name, status, activated_at)
      VALUES (${tenantId}, 'personal', ${2026 + n}, 'Home', 'active', now()) RETURNING id`;
    return { accountId: acct!.id as string, categoryId: cat!.id as string, budgetId: b!.id as string };
  });
}

describe("sign up and tenants", () => {
  it("answers null for a taken email and gives the creator an owner membership and a Free plan", async () => {
    const [again] = await db.app`SELECT lb_sign_up('ALICE@example.test', 'x', null) AS id`;
    expect(again!.id).toBeNull();
    const rows = await withTenant(db.app, { tenantId: tA, userId: alice }, (tx) =>
      tx`SELECT m.role, e.plan FROM user_tenant_memberships m JOIN entitlements e USING (tenant_id)`);
    expect(rows).toEqual([{ role: "owner", plan: "free" }]);
  });

  it("lets one login list every tenant it belongs to (firm-ready memberships)", async () => {
    const second = await newTenant(alice, "business", "Alice LLC");
    const mine = await asUser(db.app, alice, (tx) => tx`SELECT tenant_id FROM user_tenant_memberships ORDER BY created_at`);
    expect(mine.map((r) => r.tenant_id)).toEqual([tA, second]);
  });

  it("refuses to create a tenant for another login", async () => {
    await expect(asUser(db.app, alice, (tx) => tx`SELECT lb_tenant_create(${bob}, 'personal', 'Nope', null)`)).rejects.toThrow(/another login/);
  });
});

describe("tenant isolation", () => {
  it("never shows or writes another tenant's rows", async () => {
    await seedPersonal(tA, alice);
    const seen = await withTenant(db.app, { tenantId: tB, userId: bob }, (tx) => tx`SELECT count(*)::int AS n FROM budgets`);
    expect(seen[0]!.n).toBe(0);
    await expect(
      withTenant(db.app, { tenantId: tB, userId: bob }, (tx) => tx`INSERT INTO accounts (tenant_id, name) VALUES (${tA}, 'Sneaky')`),
    ).rejects.toThrow(/row-level security/);
    const none = await db.app`SELECT count(*)::int AS n FROM transactions`;
    expect(none[0]!.n).toBe(0);
  });

  it("gives the app no DELETE", async () => {
    await expect(withTenant(db.app, { tenantId: tA, userId: alice }, (tx) => tx`DELETE FROM accounts`)).rejects.toThrow(/permission denied/);
  });
});

describe("transactions", () => {
  it("skips a fingerprint already imported", async () => {
    const s = await seedPersonal(tB, bob);
    await withTenant(db.app, { tenantId: tB, userId: bob }, async (tx) => {
      const ins = () => tx`INSERT INTO transactions (tenant_id, account_id, posted_date, amount_cents, payee, source, fingerprint)
        VALUES (${tB}, ${s.accountId}, '2027-03-01', -185000, 'Landlord', 'file', 'fp-1') ON CONFLICT (tenant_id, fingerprint) DO NOTHING RETURNING id`;
      expect(await ins()).toHaveLength(1);
      expect(await ins()).toHaveLength(0);
    });
  });
});

describe("locked commitments", () => {
  it("refuse a change of amount while locked, and allow it after an unlock", async () => {
    const s = await seedPersonal(tA, alice);
    await withTenant(db.app, { tenantId: tA, userId: alice }, async (tx) => {
      const [c] = await tx`INSERT INTO commitments (tenant_id, category_id, name, kind, amount_cents, starts_on, locked, locked_by, locked_at)
        VALUES (${tA}, ${s.categoryId}, 'Rent', 'bill', 185000, '2027-01-01', true, ${alice}, now()) RETURNING id`;
      await expect(tx.savepoint((sp) => sp`UPDATE commitments SET amount_cents = 170000 WHERE id = ${c!.id}`)).rejects.toThrow(/locked/);
      await tx`UPDATE commitments SET locked = false WHERE id = ${c!.id}`;
      await tx`UPDATE commitments SET amount_cents = 170000 WHERE id = ${c!.id}`;
    });
  });
});

describe("reviews, proposals and versions", () => {
  it("claims a scheduled period once and lets manual checkups run any time", async () => {
    const s = await seedPersonal(tA, alice);
    await withTenant(db.app, { tenantId: tA, userId: alice }, async (tx) => {
      const claim = () => tx`INSERT INTO reviews (tenant_id, budget_id, kind, period_key) VALUES (${tA}, ${s.budgetId}, 'scheduled', '2027-04')
        ON CONFLICT (tenant_id, budget_id, period_key) DO NOTHING RETURNING id`;
      expect(await claim()).toHaveLength(1);
      expect(await claim()).toHaveLength(0);
      await tx`INSERT INTO reviews (tenant_id, budget_id, kind) VALUES (${tA}, ${s.budgetId}, 'manual')`;
      await tx`INSERT INTO reviews (tenant_id, budget_id, kind) VALUES (${tA}, ${s.budgetId}, 'manual')`;
      await expect(tx.savepoint((sp) => sp`INSERT INTO reviews (tenant_id, budget_id, kind, period_key) VALUES (${tA}, ${s.budgetId}, 'scheduled', '2027-13x')`)).rejects.toThrow(/period_format/);
    });
  });

  it("never changes a proposal's engine amounts, and keeps versions and the audit log insert-only", async () => {
    const s = await seedPersonal(tA, alice);
    await withTenant(db.app, { tenantId: tA, userId: alice }, async (tx) => {
      const [r] = await tx`INSERT INTO reviews (tenant_id, budget_id, kind) VALUES (${tA}, ${s.budgetId}, 'manual') RETURNING id`;
      const [p] = await tx`INSERT INTO proposals (tenant_id, review_id, budget_id, key, kind, title, rule_text, from_cents, to_cents, target_type, target_id)
        VALUES (${tA}, ${r!.id}, ${s.budgetId}, 'cat:groceries', 'cat', 'Raise Groceries', 'Groceries averaged $930 a month.', 80000, 93000, 'category', 'groceries') RETURNING id`;
      await expect(tx.savepoint((sp) => sp`UPDATE proposals SET to_cents = 99000 WHERE id = ${p!.id}`)).rejects.toThrow(/engine fields/);
      await tx`UPDATE proposals SET status = 'accepted', decided_by = ${alice}, decided_at = now() WHERE id = ${p!.id}`;
      await expect(tx.savepoint((sp) => sp`UPDATE proposals SET status = 'declined' WHERE id = ${p!.id}`)).rejects.toThrow(/already accepted/);
      await tx`INSERT INTO budget_versions (tenant_id, budget_id, version_no, effective_on, actor_user_id, reason, proposal_id, figures, content_hash)
        VALUES (${tA}, ${s.budgetId}, 1, '2027-05-01', ${alice}, 'accepted_proposal', ${p!.id}, '{"cat:groceries": "93000"}', ${sha("v1")})`;
      await tx`INSERT INTO audit_log (tenant_id, actor_user_id, action, target_type, target_id) VALUES (${tA}, ${alice}, 'proposal.accept', 'proposal', ${p!.id})`;
    });
    await expect(withTenant(db.app, { tenantId: tA, userId: alice }, (tx) => tx`UPDATE budget_versions SET figures = '{}'`)).rejects.toThrow(/permission denied/);
    await expect(db.owner`UPDATE budget_versions SET figures = '{}'`).rejects.toThrow(/cannot be changed/);
    await expect(db.owner`DELETE FROM audit_log`).rejects.toThrow(/cannot be changed/);
  });
});

describe("sessions", () => {
  it("stores only the token hash and finds a live session", async () => {
    const hash = sha(randomUUID());
    await db.app`SELECT lb_session_start(${hash}, ${alice}, now() + interval '1 hour')`;
    const [found] = await db.app`SELECT * FROM lb_session_find(${hash})`;
    expect(found!.user_id).toBe(alice);
    expect(await db.app`SELECT * FROM lb_session_find(${sha("nope")})`).toHaveLength(0);
  });
});
