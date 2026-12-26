import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withTenant, type Tx } from "@livingbudget/db";
import { testDatabase, type TestDb } from "@livingbudget/db/testing";
import type { Mail, Mailer } from "@livingbudget/connectors";
import {
  activateBudget,
  alertOverview,
  alertTick,
  callerIn,
  createTenant,
  levelsReached,
  myNoticePrefs,
  noticeRecipients,
  setAlertSettings,
  setCategoryAlert,
  setNoticePref,
  signUp,
  unsubscribe,
  unsubscribeUrl,
  wholePct,
  type Caller,
} from "../src/index.js";

// Spending and bank alerts: once per category, month and level; percent only, never amounts;
// each person's email choices and one-click unsubscribe; Free gets none. Made up data.

const KEY = "12".repeat(32);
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
let owner: string, editor: string, viewer: string, home: string, free: string;
const ids: Record<string, string> = {};
const now = new Date("2026-12-20T18:00:00Z");

const as = <T>(userId: string, tenantId: string, fn: (tx: Tx, c: Caller) => Promise<T>) =>
  withTenant(db.app, { userId, tenantId }, async (tx) => fn(tx, await callerIn(tx, userId, tenantId)));

async function spend(tenant: string, cents: number, day = "2026-12-05") {
  await db.owner`INSERT INTO transactions (tenant_id, account_id, posted_date, amount_cents, payee, category_id, fingerprint, source)
    VALUES (${tenant}, ${ids[`${tenant}:account`]!}, ${day}, ${-cents}, 'Store', ${ids[`${tenant}:Groceries`]!}, ${`fp-${Math.random()}`}, 'manual')`;
}

async function household(tenant: string) {
  await withTenant(db.app, { tenantId: tenant, userId: owner }, async (tx) => {
    const [a] = await tx`INSERT INTO accounts (tenant_id, name) VALUES (${tenant}, 'Checking') RETURNING id`;
    ids[`${tenant}:account`] = a!.id as string;
    for (const [name, kind] of [["Groceries", "variable"], ["Dining", "variable"], ["Salary", "income"]] as const) {
      const [c] = await tx`INSERT INTO categories (tenant_id, name, kind) VALUES (${tenant}, ${name}, ${kind}) RETURNING id`;
      ids[`${tenant}:${name}`] = c!.id as string;
    }
    const [b] = await tx`INSERT INTO budgets (tenant_id, mode, budget_year, name) VALUES (${tenant}, 'personal', 2026, 'Home 2026') RETURNING id`;
    ids[`${tenant}:budget`] = b!.id as string;
    for (let m = 1; m <= 12; m++) {
      const month = `2026-${String(m).padStart(2, "0")}-01`;
      await tx`INSERT INTO budget_months (tenant_id, budget_id, month, category_id, planned_cents) VALUES (${tenant}, ${b!.id as string}, ${month}, ${ids[`${tenant}:Groceries`]!}, 50000)`;
      await tx`INSERT INTO budget_months (tenant_id, budget_id, month, category_id, planned_cents) VALUES (${tenant}, ${b!.id as string}, ${month}, ${ids[`${tenant}:Dining`]!}, 20000)`;
    }
  });
  await as(owner, tenant, (tx, c) => activateBudget(tx, c, ids[`${tenant}:budget`]!));
}

beforeAll(async () => {
  process.env.LB_SEAL_KEY = KEY;
  db = await testDatabase();
  owner = (await signUp(db.app, { email: "owner@alerts.test", name: "Pat", password: "a long test password" }))!;
  editor = (await signUp(db.app, { email: "editor@alerts.test", name: null, password: "a long test password" }))!;
  viewer = (await signUp(db.app, { email: "viewer@alerts.test", name: null, password: "a long test password" }))!;
  home = await createTenant(db.app, owner, { mode: "personal", name: "Home", acceptTerms: true });
  free = await createTenant(db.app, owner, { mode: "personal", name: "Free home", acceptTerms: true });
  await db.owner`UPDATE entitlements SET plan = 'personal_paid' WHERE tenant_id = ${home}`;
  await db.owner`INSERT INTO user_tenant_memberships (user_id, tenant_id, role) VALUES (${editor}, ${home}, 'editor'), (${viewer}, ${home}, 'viewer')`;
  await household(home);
  await household(free);
}, 60_000);

afterAll(async () => {
  delete process.env.LB_SEAL_KEY;
  await db?.close();
});

describe("levels", () => {
  it("rounds percent down and finds threshold and over plan", () => {
    expect(wholePct(44_999n, 50_000n)).toBe(89);
    expect(levelsReached(44_999n, 50_000n, 90)).toEqual([]);
    expect(levelsReached(45_000n, 50_000n, 90)).toEqual([90]);
    expect(levelsReached(50_000n, 50_000n, 90)).toEqual([90]);
    expect(levelsReached(50_001n, 50_000n, 90)).toEqual([90, 101]);
    expect(levelsReached(50_000n, 50_000n, 100)).toEqual([100]);
    expect(levelsReached(10n, 0n, 90)).toEqual([]);
  });
});

describe("alert pass", () => {
  it("emails the people who decide once a category reaches 90%, with no amounts, and only once", async () => {
    await spend(home, 46_000);
    await spend(free, 46_000);
    const m = new LiveMailer();
    const r = await alertTick(db.app, m, APP, now);
    expect(r).toMatchObject({ alerts: 1, failed: 0 });
    expect(m.outbox.map((x) => x.to).sort()).toEqual(["editor@alerts.test", "owner@alerts.test"]);
    const mail = m.outbox[0]!;
    expect(mail.subject).toBe("Spending alert: Groceries");
    expect(mail.text).toContain("Groceries has reached 92% of its plan.");
    expect(mail.text).toContain("December");
    // Leave the links out: their random ids can contain "460" by chance.
    expect(mail.text.replace(/https?:\/\/\S+/g, "")).not.toMatch(/\$|460|500\.00/);
    expect(mail.text).toContain("Patent pending");
    expect(mail.unsubscribeUrl).toMatch(/^https:\/\/app\.example\.test\/api\/unsubscribe\?t=/);
    expect(mail.text).toContain(`${APP}/unsubscribe?t=`);
    const again = new LiveMailer();
    expect((await alertTick(db.app, again, APP, now)).alerts).toBe(0);
    expect(again.outbox).toEqual([]);
  });

  it("tells again once over plan", async () => {
    await spend(home, 5_000);
    const m = new LiveMailer();
    expect((await alertTick(db.app, m, APP, now)).alerts).toBe(1);
    expect(m.outbox[0]!.subject).toBe("Over plan: Groceries");
    expect(m.outbox[0]!.text).toContain("Groceries is over its plan (102% spent).");
  });

  it("follows a category's own choice and the budget switch", async () => {
    await as(owner, home, (tx, c) => setCategoryAlert(tx, c, ids[`${home}:Dining`]!, "50"));
    await db.owner`INSERT INTO transactions (tenant_id, account_id, posted_date, amount_cents, payee, category_id, fingerprint, source)
      VALUES (${home}, ${ids[`${home}:account`]!}, '2026-12-06', -10500, 'Cafe', ${ids[`${home}:Dining`]!}, 'fp-dining', 'manual')`;
    const view = await as(owner, home, (tx, c) => alertOverview(tx, c, ids[`${home}:budget`]!, "2026-12"));
    expect(view.rows.find((r) => r.name === "Dining")).toMatchObject({ choice: "50", thresholdPct: 50, spentPct: 52 });
    expect(view.rows.map((r) => r.name)).not.toContain("Salary");
    await as(owner, home, (tx, c) => setAlertSettings(tx, c, { enabled: false, thresholdPct: 90 }));
    expect((await alertTick(db.app, new LiveMailer(), APP, now)).alerts).toBe(0);
    await as(owner, home, (tx, c) => setAlertSettings(tx, c, { enabled: true, thresholdPct: 90 }));
    await as(owner, home, (tx, c) => setCategoryAlert(tx, c, ids[`${home}:Dining`]!, "off"));
    expect((await alertTick(db.app, new LiveMailer(), APP, now)).alerts).toBe(0);
    await as(owner, home, (tx, c) => setCategoryAlert(tx, c, ids[`${home}:Dining`]!, "default"));
    const view2 = await as(owner, home, (tx, c) => alertOverview(tx, c, ids[`${home}:budget`]!, "2026-12"));
    expect(view2.rows.find((r) => r.name === "Dining")).toMatchObject({ choice: "default", thresholdPct: 90 });
  });

  it("only editors and up change alerts, and Free has none", async () => {
    await expect(as(viewer, home, (tx, c) => setAlertSettings(tx, c, { enabled: false, thresholdPct: 90 }))).rejects.toThrow(/owner or editor/);
    await expect(as(owner, free, (tx, c) => setAlertSettings(tx, c, { enabled: true, thresholdPct: 80 }))).rejects.toThrow(/not found/);
  });
});

describe("email choices", () => {
  it("a person turns a kind off for themselves only", async () => {
    await as(editor, home, (tx, c) => setNoticePref(tx, c, "spending_alerts", false));
    expect((await as(editor, home, (tx, c) => myNoticePrefs(tx, c))).spending_alerts).toBe(false);
    expect((await as(owner, home, (tx, c) => myNoticePrefs(tx, c))).spending_alerts).toBe(true);
    await db.owner`DELETE FROM alert_events WHERE tenant_id = ${home}`;
    const m = new LiveMailer();
    await alertTick(db.app, m, APP, now);
    expect(m.outbox.map((x) => x.to)).toEqual(["owner@alerts.test"]);
  });

  it("one-click unsubscribe works for its own kind and refuses a changed link", async () => {
    const url = unsubscribeUrl(APP, owner, home, "checkup_ready")!;
    const t = new URL(url).searchParams.get("t")!;
    // Swap the last letter for a different one; the signature may already end in "x".
    expect(await unsubscribe(db.app, t.slice(0, -1) + (t.endsWith("x") ? "y" : "x"))).toBeNull();
    const forged = `${Buffer.from(`${owner}.${home}.spending_alerts`).toString("base64url")}.${t.split(".")[1]}`;
    expect(await unsubscribe(db.app, forged)).toBeNull();
    expect(await unsubscribe(db.app, t)).toEqual({ kind: "checkup_ready", tenantName: "Home" });
    expect((await as(owner, home, (tx, c) => myNoticePrefs(tx, c))).checkup_ready).toBe(false);
    // The checkup notice now skips the owner.
    const people = await withTenant(db.app, { tenantId: home }, (tx) => noticeRecipients(tx, "checkup_ready"));
    expect(people.map((x) => x.email)).toEqual(["editor@alerts.test"]);
  });
});

describe("bank alerts", () => {
  it("tells once when a link needs signing in, and again after it breaks a second time", async () => {
    const [cn] = await db.owner`INSERT INTO connections (tenant_id, provider, item_id, institution, status, created_by)
      VALUES (${home}, 'plaid', 'item-alerts', 'First Test Bank', 'needs_relink', ${owner}) RETURNING id`;
    const m = new LiveMailer();
    expect((await alertTick(db.app, m, APP, now)).bankAlerts).toBe(1);
    const bankMail = m.outbox.filter((x) => x.subject.includes("First Test Bank"));
    expect(bankMail.map((x) => x.to).sort()).toEqual(["editor@alerts.test", "owner@alerts.test"]);
    expect(bankMail[0]!.text).toContain(`${APP}/app/${home}/banks`);
    expect((await alertTick(db.app, new LiveMailer(), APP, now)).bankAlerts).toBe(0);
    await db.owner`UPDATE connections SET status = 'active' WHERE id = ${cn!.id as string}`;
    await db.owner`UPDATE connections SET status = 'needs_relink' WHERE id = ${cn!.id as string}`;
    expect((await alertTick(db.app, new LiveMailer(), APP, now)).bankAlerts).toBe(1);
  });
});
