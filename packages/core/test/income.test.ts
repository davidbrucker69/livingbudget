import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testDatabase, type TestDb } from "@livingbudget/db/testing";
import type { Mail, Mailer, Stripe } from "@livingbudget/connectors";
import {
  adminAuditLog,
  adminIncome,
  adminWorkspaceList,
  createTenant,
  finishAdminEmailCode,
  newAdminBrowserToken,
  resolveAdminCookie,
  setAdminGoal,
  signUp,
  startAdminEmailCode,
  syncIncome,
  type AdminCtx,
} from "../src/index.js";

// The income dials: only a charge that went through makes someone a paying customer, a free
// trial never does, reading Stripe twice changes nothing, and the rows add up. Made up data.

let db: TestDb;
let a: AdminCtx;
const tenant: Record<string, string> = {};
/** Everything happens around this moment: June 18, 2027, 10 AM Central. */
const NOW = new Date("2027-06-18T15:00:00Z");
const at = (iso: string) => new Date(iso);
const secs = (iso: string) => Math.floor(at(iso).getTime() / 1000);

interface Txn {
  id: string;
  amount: number;
  fee: number;
  currency: string;
  created: number;
  reporting_category: string;
  source: { customer: string } | null;
}
const txn = (id: string, category: string, amount: number, fee: number, when: string, customer: string | null = null): Txn => ({ id, amount, fee, currency: "usd", created: secs(when), reporting_category: category, source: customer ? { customer } : null });

/** Two rows a page, newest first, like Stripe. */
class FakeStripe {
  txns: Txn[] = [];
  down = false;
  from: number[] = [];
  async request(_m: string, path: string, p: { created: { gte: number }; starting_after?: string }) {
    if (this.down) throw new Error("Stripe 403 more_permissions_required");
    expect(path).toBe("/v1/balance_transactions");
    this.from.push(p.created.gte);
    const all = this.txns.filter((t) => t.created >= p.created.gte).sort((x, y) => y.created - x.created);
    const i = p.starting_after ? all.findIndex((t) => t.id === p.starting_after) + 1 : 0;
    return { data: all.slice(i, i + 2), has_more: all.length > i + 2 };
  }
}
const stripe = new FakeStripe();
const sync = (now = NOW) => syncIncome(db.app, stripe as unknown as Stripe, now);

const sub = async (name: string, plan: string, every: string, stripeStatus: string, ends: string, more: { extra?: number; sites?: number; cancel?: boolean; status?: string } = {}) => {
  const id = tenant[name]!;
  const status = more.status ?? (stripeStatus === "trialing" ? "active" : stripeStatus);
  await db.owner`INSERT INTO billing_customers (tenant_id, stripe_customer_id) VALUES (${id}, ${`cus_${name}`}) ON CONFLICT DO NOTHING`;
  await db.owner`INSERT INTO subscriptions (tenant_id, stripe_subscription_id, plan, billing_interval, status, stripe_status, current_period_end, extra_quantity, plugin_sites, cancel_at_period_end)
    VALUES (${id}, ${`sub_${name}`}, ${plan}, ${every}, ${status}, ${stripeStatus}, ${at(ends)}, ${more.extra ?? 0}, ${more.sites ?? 0}, ${more.cancel ?? false})
    ON CONFLICT (tenant_id) DO UPDATE SET status = EXCLUDED.status, stripe_status = EXCLUDED.stripe_status, plan = EXCLUDED.plan, billing_interval = EXCLUDED.billing_interval,
      current_period_end = EXCLUDED.current_period_end, extra_quantity = EXCLUDED.extra_quantity, cancel_at_period_end = EXCLUDED.cancel_at_period_end`;
  await db.owner`UPDATE entitlements SET plan = ${plan}, billing_interval = ${every}, status = 'active' WHERE tenant_id = ${id}`;
};

beforeAll(async () => {
  db = await testDatabase();
  const box: Mail[] = [];
  const mailer: Mailer = { live: true, send: async (m) => (box.push(m), "sent") };
  const browser = newAdminBrowserToken();
  await startAdminEmailCode(db.app, mailer, "boss@shop.co", browser);
  const token = await finishAdminEmailCode(db.app, "boss@shop.co", browser, /code is (\d{6})/.exec(box[0]!.text)![1]!);
  a = (await resolveAdminCookie(db.app, token!, { ADMIN_EMAILS: "boss@shop.co" }))!;
  for (const [name, mode] of [["ann", "personal"], ["ben", "personal"], ["cat", "personal"], ["dan", "business"], ["eve", "business"], ["fay", "personal"]] as const) {
    const u = (await signUp(db.app, { email: `${name}@home.co`, name, password: "a long test password" }))!;
    tenant[name] = await createTenant(db.app, u, { mode, name: `${name} place`, acceptTerms: true });
    await db.owner`UPDATE users SET created_at = ${at(name === "ann" ? "2027-05-02T15:00:00Z" : "2027-06-15T15:00:00Z")} WHERE id = ${u}`;
  }
}, 60_000);

afterAll(async () => {
  await db?.close();
});

describe("income dials", () => {
  it("reads as zero before the first customer", async () => {
    await sync();
    const i = await adminIncome(a, NOW);
    expect(i.month).toBe("2027-06");
    expect(i.monthly).toMatchObject({ cents: 0n, goalCents: null, customers: 0, changeCents: 0n });
    expect(i.monthly.months.map((m) => m.month)).toEqual(["2027-01", "2027-02", "2027-03", "2027-04", "2027-05", "2027-06"]);
    expect(i.collected).toMatchObject({ cents: 0n, dueCents: 0n, keptCents: 0n, failed: [] });
    expect(i.trials).toMatchObject({ ended: 0, onTrial: 0, ending: [] });
    expect(i.updatedAt).toEqual(NOW);
  });

  it("a free trial is on trial, never paying", async () => {
    await sub("ann", "personal_paid", "month", "trialing", "2027-06-10T15:00:00Z", { extra: 1 });
    await sub("ben", "personal_paid", "year", "trialing", "2027-06-21T15:00:00Z");
    await sub("cat", "personal_paid", "month", "trialing", "2027-06-30T15:00:00Z", { cancel: true });
    await sub("dan", "business_paid", "year", "trialing", "2027-06-12T15:00:00Z");
    await sync(at("2027-06-09T15:00:00Z"));
    const i = await adminIncome(a, NOW);
    expect(i.monthly.customers).toBe(0);
    // 4.99 + 1.00 + 4.00 + 4.99, and 278.00 / 12.
    expect(i.trials.plans).toEqual([
      { plan: "personal_paid", people: 3, canceling: 1, cents: 1498n },
      { plan: "business_paid", people: 1, canceling: 0, cents: 2317n },
    ]);
    expect(i.trials.ending.map((e) => e.email)).toEqual(["ben@home.co"]);
    // Ben's first yearly charge is due; Cat's trial will end with no charge.
    expect(i.collected.toCome).toEqual({ n: 1, cents: 4800n });
    expect((await adminWorkspaceList(a, { show: "paid" })).total).toBe(0);
    expect((await adminWorkspaceList(a, { show: "trial" })).total).toBe(4);
  });

  it("a charge makes them paying, and reading Stripe again changes nothing", async () => {
    await sub("ann", "personal_paid", "month", "active", "2027-07-10T15:00:00Z", { extra: 1 });
    await sub("dan", "business_paid", "year", "active", "2028-06-12T15:00:00Z");
    stripe.txns.push(
      txn("txn_1", "charge", 599, 47, "2027-06-10T16:00:00Z", "cus_ann"),
      txn("txn_2", "charge", 27800, 836, "2027-06-12T16:00:00Z", "cus_dan"),
      txn("txn_3", "refund", -100, 0, "2027-06-13T16:00:00Z"),
      txn("txn_4", "fee", -25, 0, "2027-06-14T16:00:00Z"),
      txn("txn_5", "payout", -20000, 0, "2027-06-14T17:00:00Z"),
      txn("txn_old", "charge", 9900, 317, "2027-06-01T04:59:00Z"),
    );
    // As if the last good read was June 2: this one starts three days before it.
    await db.owner`UPDATE income_sync SET last_ok_at = ${at("2027-06-02T15:00:00Z")}`;
    await sync();
    await sync();
    expect(stripe.from.at(-1)).toBe(secs("2027-06-15T15:00:00Z"));
    const i = await adminIncome(a, NOW);
    expect(i.monthly.customers).toBe(2);
    expect(i.monthly.plans.filter((p) => p.customers)).toEqual([
      { plan: "personal_paid", customers: 1, payMonthly: 1, payYearly: 0, cents: 499n },
      { plan: "extra", customers: 1, payMonthly: 1, payYearly: 0, cents: 100n },
      { plan: "business_paid", customers: 1, payMonthly: 0, payYearly: 1, cents: 2317n },
    ]);
    expect(i.monthly.cents).toBe(2916n);
    expect(i.monthly.months.at(-1)!.cents).toBe(2916n);
    expect(i.monthly.months.at(-2)!.cents).toBe(0n);
    expect(i.monthly.changes.started).toEqual({ n: 2, cents: 2916n });
    // The payment at 11:59 PM Central on May 31 is May's.
    expect(i.collected.cents).toBe(28399n);
    expect(i.collected.plans).toEqual([
      { plan: "personal_paid", payments: 1, cents: 599n },
      { plan: "business_paid", payments: 1, cents: 27800n },
    ]);
    expect(i.collected.refunds).toEqual({ n: 1, cents: -100n });
    expect(i.collected.feeCents).toBe(-908n);
    expect(i.collected.keptCents).toBe(28399n - 100n - 908n);
    expect(i.trials).toMatchObject({ stayed: 2, ended: 2, onTrial: 2 });
    expect((await adminWorkspaceList(a, { show: "paid" })).total).toBe(2);
  });

  it("a failed first charge is due, not income, and not a trial that ended yet", async () => {
    await sub("ben", "personal_paid", "year", "past_due", "2028-06-18T15:00:00Z");
    await sync();
    const i = await adminIncome(a, NOW);
    expect(i.monthly.customers).toBe(2);
    expect(i.collected.failed).toEqual([expect.objectContaining({ email: "ben@home.co", customer: "cus_ben", cents: 4800n })]);
    expect(i.collected.dueCents).toBe(28399n + 4800n);
    expect(i.trials.ended).toBe(2);
  });

  it("follows a plan change, a cancel and a trial that ended with no charge", async () => {
    await sub("dan", "business_multi", "year", "active", "2028-06-12T15:00:00Z");
    await sync();
    await sub("ann", "personal_paid", "month", "canceled", "2027-07-10T15:00:00Z", { extra: 1 });
    await sub("cat", "personal_paid", "month", "canceled", "2027-06-18T15:00:00Z");
    await sync();
    const i = await adminIncome(a, NOW);
    expect(i.monthly.customers).toBe(1);
    expect(i.monthly.cents).toBe(4717n);
    const c = i.monthly.changes;
    expect([c.started.n, c.changed.n, c.stopped.n]).toEqual([2, 1, 1]);
    expect(c.started.cents + c.changed.cents + c.stopped.cents).toBe(i.monthly.changeCents);
    expect(i.monthly.changeCents).toBe(4717n);
    expect(i.trials).toMatchObject({ stayed: 2, ended: 3 });
  });

  it("an old charge never makes a new trial paying", async () => {
    await db.owner`DELETE FROM subscriptions WHERE tenant_id = ${tenant.ann!}`;
    await sub("ann", "personal_paid", "month", "trialing", "2027-07-18T15:00:00Z");
    await db.owner`UPDATE subscriptions SET stripe_subscription_id = 'sub_ann2' WHERE tenant_id = ${tenant.ann!}`;
    await db.owner`UPDATE income_sync SET last_ok_at = NULL`;
    await sync();
    const i = await adminIncome(a, NOW);
    expect(i.monthly.customers).toBe(1);
    expect(i.trials.onTrial).toBe(1);
  });

  it("counts signups and how far they got", async () => {
    const i = await adminIncome(a, NOW);
    expect(i.signups).toMatchObject({ total: 5, goal: null, startedTrial: 3 });
    expect(i.signups.weeks).toHaveLength(8);
    expect(i.signups.weeks.at(-1)).toEqual({ from: "2027-06-12", n: 5 });
    expect(i.signups.weeks.slice(4).reduce((x, w) => x + w.n, 0)).toBe(i.signups.total);
    expect(i.signups.kinds.map((k) => [k.kind, k.n])).toEqual([["personal", 3], ["business", 2]]);
    expect(i.signups.newest).toHaveLength(3);
  });

  it("sets, checks and clears goals, and audits them", async () => {
    await setAdminGoal(a, "monthly_income", "$1,500.5");
    await setAdminGoal(a, "signups", "60");
    let i = await adminIncome(a, NOW);
    expect(i.monthly.goalCents).toBe(150050n);
    expect(i.signups.goal).toBe(60);
    await expect(setAdminGoal(a, "signups", "6.5")).rejects.toThrow(/whole number/);
    await expect(setAdminGoal(a, "monthly_income", "lots")).rejects.toThrow(/amount/);
    await setAdminGoal(a, "signups", "");
    i = await adminIncome(a, NOW);
    expect(i.signups.goal).toBeNull();
    expect((await adminAuditLog(a)).filter((l) => l.action === "admin.goal_set")).toHaveLength(3);
  });

  it("keeps the last numbers and says so when Stripe refuses", async () => {
    stripe.down = true;
    await expect(sync(at("2027-06-18T16:00:00Z"))).rejects.toThrow(/403/);
    const i = await adminIncome(a, NOW);
    expect(i.error).toMatch(/403/);
    expect(i.updatedAt).toEqual(NOW);
    expect(i.monthly.customers).toBe(1);
  });

  it("is closed to anyone without an admin session", async () => {
    await expect(adminIncome({ ...a, adminHash: "0".repeat(64) }, NOW)).rejects.toThrow(/admin session required/);
    await expect(db.app`SELECT * FROM income_payments`).rejects.toThrow(/permission denied/);
  });
});
