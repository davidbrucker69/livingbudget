import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withTenant, type Tx } from "@livingbudget/db";
import { testDatabase, type TestDb } from "@livingbudget/db/testing";
import { acceptProposal, callerIn, createTenant, isDue, LbError, periodKeyOf, scheduledTick, setScheduledCheckups, signUp, type Caller } from "../src/index.js";

// Scheduled checkups: due days, the once-per-period claim, plan gating, and that a process
// can run a checkup but only a person decides. Made up data.

let db: TestDb;
let owner: string, paid: string, free: string;
const budgets: Record<string, string> = {};

async function seed(tenant: string) {
  return withTenant(db.app, { tenantId: tenant, userId: owner }, async (tx) => {
    const [a] = await tx`INSERT INTO accounts (tenant_id, name) VALUES (${tenant}, 'Checking') RETURNING id`;
    const [g] = await tx`INSERT INTO categories (tenant_id, name, kind) VALUES (${tenant}, 'Groceries', 'variable') RETURNING id`;
    const [b] = await tx`INSERT INTO budgets (tenant_id, mode, budget_year, name, status, activated_at) VALUES (${tenant}, 'personal', 2027, 'Home', 'active', now()) RETURNING id`;
    for (let m = 1; m <= 12; m++) {
      await tx`INSERT INTO budget_months (tenant_id, budget_id, month, category_id, planned_cents) VALUES (${tenant}, ${b!.id as string}, ${`2027-${String(m).padStart(2, "0")}-01`}, ${g!.id as string}, 50000)`;
    }
    for (const [d, amt] of [["2027-01-10", -70000n], ["2027-02-10", -70000n], ["2027-03-10", -70000n]] as const) {
      await tx`INSERT INTO transactions (tenant_id, account_id, posted_date, amount_cents, payee, normalized_payee, category_id, source, fingerprint)
        VALUES (${tenant}, ${a!.id as string}, ${d}, ${amt}, 'Market', 'market', ${g!.id as string}, 'manual', ${"f" + d})`;
    }
    return b!.id as string;
  });
}

const as = <T>(tenant: string, work: (tx: Tx, c: Caller) => Promise<T>) =>
  withTenant(db.app, { tenantId: tenant, userId: owner }, async (tx) => work(tx, await callerIn(tx, owner, tenant)));

beforeAll(async () => {
  db = await testDatabase();
  owner = (await signUp(db.app, { email: "sched@example.test", name: null, password: "a long test password" }))!;
  paid = await createTenant(db.app, owner, { mode: "personal", name: "Paid", acceptTerms: true });
  free = await createTenant(db.app, owner, { mode: "personal", name: "Free", acceptTerms: true });
  await db.owner`UPDATE entitlements SET plan = 'personal_paid' WHERE tenant_id = ${paid}`;
  budgets.paid = await seed(paid);
  budgets.free = await seed(free);
  await as(paid, (tx, c) => setScheduledCheckups(tx, c, budgets.paid!, { on: true, frequency: "monthly", runDay: 5 }));
  // A Free household cannot turn it on; the row is written as the owner role to prove the tick skips it.
  await db.owner`INSERT INTO review_settings (tenant_id, budget_id, live_on, frequency, run_day) VALUES (${free}, ${budgets.free!}, true, 'monthly', 5)`;
}, 60_000);

afterAll(async () => {
  await db?.close();
});

describe("scheduled checkups", () => {
  it("knows due days and period keys", () => {
    expect(isDue("monthly", 5, "2027-04-04")).toBe(false);
    expect(isDue("monthly", 5, "2027-04-05")).toBe(true);
    expect(periodKeyOf("monthly", "2027-04-05")).toBe("2027-04");
    expect(periodKeyOf("quarterly", "2027-05-05")).toBe("2027-Q2");
    expect(periodKeyOf("weekly", "2027-04-05")).toMatch(/^2027-W\d{2}$/);
  });

  it("keeps Free households from turning them on", async () => {
    let code = "none";
    try {
      await as(free, (tx, c) => setScheduledCheckups(tx, c, budgets.free!, { on: true, frequency: "monthly", runDay: 5 }));
    } catch (e) {
      code = e instanceof LbError ? e.code : "other";
    }
    expect(code).toBe("NOT_FOUND");
  });

  it("runs once per period, skips a plan without them, and leaves the decision to a person", async () => {
    const early = await scheduledTick(db.app, new Date("2027-04-03T15:00:00Z"));
    expect(early).toEqual({ ran: 0, alreadyDone: 0, skipped: 0, failed: 0 });
    const first = await scheduledTick(db.app, new Date("2027-04-06T15:00:00Z"));
    expect(first).toEqual({ ran: 1, alreadyDone: 0, skipped: 1, failed: 0 });
    const second = await scheduledTick(db.app, new Date("2027-04-07T15:00:00Z"));
    expect(second).toEqual({ ran: 0, alreadyDone: 1, skipped: 1, failed: 0 });

    const seen = await as(paid, (tx) => tx`SELECT r.kind, r.period_key, r.run_by, p.id, p.to_cents FROM reviews r JOIN proposals p ON p.review_id = r.id`);
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ kind: "scheduled", period_key: "2027-04", run_by: null, to_cents: 70000n });
    const who = await as(paid, (tx) => tx`SELECT actor_process FROM audit_log WHERE action = 'review.run'`);
    expect(who).toEqual([{ actor_process: "scheduler" }]);
    const r = await as(paid, (tx, c) => acceptProposal(tx, c, seen[0]!.id as string));
    expect(r.status).toBe("accepted");
  });
});
