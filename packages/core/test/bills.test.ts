import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withTenant, type Tx } from "@livingbudget/db";
import { testDatabase, type TestDb } from "@livingbudget/db/testing";
import type { Mail, Mailer } from "@livingbudget/connectors";
import {
  addBill,
  addSuggestedBill,
  billReminderTick,
  billSuggestions,
  callerIn,
  createTenant,
  dismissSuggestion,
  listBills,
  lockedByCategory,
  setCommitmentLock,
  setNoticePref,
  signUp,
  stopBill,
  upcomingBills,
  updateBill,
  type Caller,
} from "../src/index.js";

// Recurring bills: add, edit, lock and stop; due dates in the next 30 days marked paid from the
// statement; suggestions from repeating charges (figures recomputed on the server); reminders
// 3 days ahead, once, no amounts, only on a plan with alerts. Made up data.

const APP = "https://app.example.test";
class LiveMailer implements Mailer {
  readonly live = true;
  outbox: Mail[] = [];
  async send(m: Mail) {
    this.outbox.push(m);
    return "sent" as const;
  }
}

let db: TestDb;
let owner: string, viewer: string, home: string, free: string;
const ids: Record<string, string> = {};
const today = "2026-12-20";
const now = new Date("2026-12-20T18:00:00Z");

const as = <T>(userId: string, tenantId: string, fn: (tx: Tx, c: Caller) => Promise<T>) =>
  withTenant(db.app, { userId, tenantId }, async (tx) => fn(tx, await callerIn(tx, userId, tenantId)));

async function charge(tenant: string, day: string, cents: number, payee: string, cat: string | null) {
  await db.owner`INSERT INTO transactions (tenant_id, account_id, posted_date, amount_cents, payee, normalized_payee, category_id, fingerprint, source)
    VALUES (${tenant}, ${ids[`${tenant}:account`]!}, ${day}, ${-cents}, ${payee}, ${payee.toLowerCase()}, ${cat ? ids[`${tenant}:${cat}`]! : null}, ${`fp-${Math.random()}`}, 'manual')`;
}

async function household(tenant: string) {
  await withTenant(db.app, { tenantId: tenant, userId: owner }, async (tx) => {
    await tx`UPDATE tenants SET timezone = 'America/Chicago'`;
    const [a] = await tx`INSERT INTO accounts (tenant_id, name) VALUES (${tenant}, 'Checking') RETURNING id`;
    ids[`${tenant}:account`] = a!.id as string;
    for (const [name, kind] of [["Utilities", "fixed_bill"], ["Fun", "variable"]] as const) {
      const [c] = await tx`INSERT INTO categories (tenant_id, name, kind) VALUES (${tenant}, ${name}, ${kind}) RETURNING id`;
      ids[`${tenant}:${name}`] = c!.id as string;
    }
  });
}

beforeAll(async () => {
  process.env.LB_SEAL_KEY = "34".repeat(32);
  db = await testDatabase();
  owner = (await signUp(db.app, { email: "owner@bills.test", name: "Pat", password: "a long test password" }))!;
  viewer = (await signUp(db.app, { email: "viewer@bills.test", name: null, password: "a long test password" }))!;
  home = await createTenant(db.app, owner, { mode: "personal", name: "Home", acceptTerms: true });
  free = await createTenant(db.app, owner, { mode: "personal", name: "Free home", acceptTerms: true });
  await db.owner`UPDATE entitlements SET plan = 'personal_paid' WHERE tenant_id = ${home}`;
  await db.owner`INSERT INTO user_tenant_memberships (user_id, tenant_id, role) VALUES (${viewer}, ${home}, 'viewer')`;
  await household(home);
  await household(free);
}, 60_000);

afterAll(async () => {
  delete process.env.LB_SEAL_KEY;
  await db?.close();
});

const water = () => ({ name: "Water", categoryId: ids[`${home}:Utilities`]!, amountCents: 4200n, frequency: "monthly", startsOn: "2026-01-22", matchPayee: "City Water" });

describe("bills", () => {
  it("adds a bill, lists it with its next due date, and only editors may", async () => {
    ids.water = await as(owner, home, (tx, c) => addBill(tx, c, water()));
    const [b] = await as(owner, home, (tx) => listBills(tx, today));
    expect(b).toMatchObject({ name: "Water", amountCents: 4200n, frequency: "monthly", nextDue: "2026-12-22", matchPayee: "city water", locked: false });
    await expect(as(viewer, home, (tx, c) => addBill(tx, c, water()))).rejects.toThrow(/owner or editor/);
    await expect(as(owner, home, (tx, c) => addBill(tx, c, { ...water(), frequency: "daily" }))).rejects.toThrow(/how often/);
    await expect(as(owner, home, (tx, c) => addBill(tx, c, { ...water(), amountCents: 0n }))).rejects.toThrow(/above zero/);
    await expect(as(owner, home, (tx, c) => addBill(tx, c, { ...water(), endsOn: "2025-01-01" }))).rejects.toThrow(/on or after/);
  });

  it("shows the next 30 days, marking a due date paid from a matching charge", async () => {
    let up = await as(owner, home, (tx) => upcomingBills(tx, today));
    expect(up.map((u) => [u.name, u.dueOn, u.paid])).toEqual([["Water", "2026-12-22", false]]);
    await charge(home, "2026-12-19", 4150, "City Water", null);
    up = await as(owner, home, (tx) => upcomingBills(tx, today));
    expect(up[0]).toMatchObject({ dueOn: "2026-12-22", paid: true });
  });

  it("edits, locks into the plan, refuses an amount change while locked, and stops", async () => {
    await as(owner, home, (tx, c) => updateBill(tx, c, ids.water!, { ...water(), amountCents: 4500n, name: "City water" }));
    await as(owner, home, (tx, c) => setCommitmentLock(tx, c, ids.water!, true));
    const locked = await as(owner, home, (tx) => lockedByCategory(tx, "2026-12" as never));
    expect(locked.get(ids[`${home}:Utilities`]!)).toBe(4500n);
    await expect(as(owner, home, (tx, c) => updateBill(tx, c, ids.water!, { ...water(), amountCents: 100n }))).rejects.toThrow(/locked/);
    await as(owner, home, (tx, c) => stopBill(tx, c, ids.water!));
    expect(await as(owner, home, (tx) => listBills(tx, today))).toEqual([]);
    expect((await as(owner, home, (tx) => lockedByCategory(tx, "2026-12" as never))).size).toBe(0);
    const audit = await db.owner`SELECT action FROM audit_log WHERE tenant_id = ${home} AND target_type = 'commitment' ORDER BY id`;
    expect(audit.map((r) => r.action)).toEqual(["bill.create", "bill.update", "commitment.lock", "bill.stop"]);
  });
});

describe("suggestions", () => {
  it("suggests repeating charges, adds one with figures found on the server, and forgets a dismissed one", async () => {
    for (const d of ["2026-09-08", "2026-10-08", "2026-11-09", "2026-12-08"]) await charge(home, d, 1599, "StreamFlix", "Fun");
    for (const d of ["2026-10-01", "2026-11-01", "2026-12-01"]) await charge(home, d, 3000, "Gym Co", null);
    await charge(home, "2026-12-02", 999, "One Off Shop", "Fun");
    const s = await as(owner, home, (tx) => billSuggestions(tx, today));
    expect(s.map((x) => [x.payee, x.frequency, x.amountCents, x.nextDue])).toEqual([
      ["gym co", "monthly", 3000n, "2027-01-01"],
      ["streamflix", "monthly", 1599n, "2027-01-08"],
    ]);
    await expect(as(owner, home, (tx, c) => addSuggestedBill(tx, c, "gym co", today, null))).rejects.toThrow(/category/);
    await as(owner, home, (tx, c) => addSuggestedBill(tx, c, "streamflix", today, null));
    const [b] = await as(owner, home, (tx) => listBills(tx, today));
    expect(b).toMatchObject({ name: "StreamFlix", amountCents: 1599n, nextDue: "2027-01-08", categoryId: ids[`${home}:Fun`], matchPayee: "streamflix" });
    await as(owner, home, (tx, c) => dismissSuggestion(tx, c, "gym co"));
    expect(await as(owner, home, (tx) => billSuggestions(tx, today))).toEqual([]);
    await expect(as(owner, home, (tx, c) => addSuggestedBill(tx, c, "gym co", today, ids[`${home}:Fun`]!))).rejects.toThrow(/no longer/);
  });
});

describe("reminders", () => {
  it("emails 3 days ahead once, names the bill and date with no amount, and skips Free and opted out people", async () => {
    await as(owner, home, (tx, c) => addBill(tx, c, { name: "Phone", categoryId: ids[`${home}:Utilities`]!, amountCents: 6500n, frequency: "monthly", startsOn: "2026-11-23" }));
    await as(owner, free, (tx, c) => addBill(tx, c, { name: "Phone", categoryId: ids[`${free}:Utilities`]!, amountCents: 6500n, frequency: "monthly", startsOn: "2026-11-23" }));
    const m = new LiveMailer();
    const r = await billReminderTick(db.app, m, APP, now);
    expect(r).toMatchObject({ reminders: 1, emails: 1, failed: 0 });
    const mail = m.outbox[0]!;
    expect(mail.to).toBe("owner@bills.test");
    expect(mail.subject).toBe("Bill due soon: Phone");
    expect(mail.text).toContain("Phone is due Wednesday, December 23.");
    expect(mail.text).not.toMatch(/\$|65\.00|6500/);
    expect(mail.unsubscribeUrl).toMatch(/\/api\/unsubscribe\?t=/);
    expect((await billReminderTick(db.app, new LiveMailer(), APP, now)).reminders).toBe(0);

    await as(owner, home, (tx, c) => addBill(tx, c, { name: "Internet", categoryId: ids[`${home}:Utilities`]!, amountCents: 7000n, frequency: "monthly", startsOn: "2026-11-22" }));
    await as(owner, home, (tx, c) => setNoticePref(tx, c, "bill_reminders", false));
    const quiet = new LiveMailer();
    expect(await billReminderTick(db.app, quiet, APP, now)).toMatchObject({ reminders: 1, emails: 0 });
    expect(quiet.outbox).toEqual([]);
  });
});
