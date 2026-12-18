import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withTenant } from "@livingbudget/db";
import { testDatabase, type TestDb } from "@livingbudget/db/testing";
import { NoMailer } from "@livingbudget/connectors";
import { createTenant, finishPasswordReset, notifyCheckupReady, requestPasswordReset, scheduledTick, setScheduledCheckups, callerIn, signIn, signUp } from "../src/index.js";

// Email with a mailer that only keeps messages in memory: reset links work once, for an hour,
// end every session, and say nothing about unknown emails; checkup notices go to the people
// who decide, carry no amounts, and only when there is something to decide. Made up data.

let db: TestDb;
let owner: string, viewer: string, home: string;
const APP = "https://app.example.test";

beforeAll(async () => {
  db = await testDatabase();
  owner = (await signUp(db.app, { email: "mail@example.test", name: "Pat", password: "a long test password" }))!;
  viewer = (await signUp(db.app, { email: "viewer@example.test", name: null, password: "a long test password" }))!;
  home = await createTenant(db.app, owner, { mode: "personal", name: "Home", acceptTerms: true });
  await db.owner`INSERT INTO user_tenant_memberships (user_id, tenant_id, role) VALUES (${viewer}, ${home}, 'viewer')`;
}, 60_000);

afterAll(async () => {
  await db?.close();
});

const tokenOf = (m: NoMailer) => /reset\?t=([A-Za-z0-9_-]+)/.exec(m.outbox.at(-1)!.text)![1]!;

describe("password reset", () => {
  it("answers the same for an unknown email and sends nothing", async () => {
    const m = new NoMailer(true);
    await requestPasswordReset(db.app, m, "nobody@example.test", APP);
    await requestPasswordReset(db.app, m, "not an email", APP);
    expect(m.outbox).toEqual([]);
  });

  it("sets a new password once and ends every session", async () => {
    const m = new NoMailer(true);
    const session = await signIn(db.app, "mail@example.test", "a long test password");
    await requestPasswordReset(db.app, m, "MAIL@example.test", APP);
    expect(m.outbox[0]!.to).toBe("mail@example.test");
    expect(m.outbox[0]!.text).toContain(`${APP}/reset?t=`);
    expect(m.outbox[0]!.html).toContain("Patent pending");
    const t = tokenOf(m);
    const [stored] = await db.owner`SELECT count(*)::int AS n FROM password_resets WHERE token_hash LIKE ${`%${t}%`}`;
    expect(stored!.n).toBe(0);
    await expect(finishPasswordReset(db.app, t, "short")).rejects.toThrow();
    expect(await finishPasswordReset(db.app, t, "a brand new password")).toBe(true);
    expect(await finishPasswordReset(db.app, t, "another new password")).toBe(false);
    expect(await signIn(db.app, "mail@example.test", "a long test password")).toBeNull();
    expect(await signIn(db.app, "mail@example.test", "a brand new password")).not.toBeNull();
    const [s] = await db.owner`SELECT ended_at FROM sessions WHERE user_id = ${owner} ORDER BY created_at LIMIT 1`;
    expect(session).not.toBeNull();
    expect(s!.ended_at).not.toBeNull();
  });

  it("a newer link ends the older one, and links expire", async () => {
    const m = new NoMailer(true);
    await requestPasswordReset(db.app, m, "viewer@example.test", APP);
    const first = tokenOf(m);
    await requestPasswordReset(db.app, m, "viewer@example.test", APP);
    expect(await finishPasswordReset(db.app, first, "a brand new password")).toBe(false);
    await requestPasswordReset(db.app, m, "viewer@example.test", APP, new Date(Date.now() - 2 * 3600_000));
    expect(await finishPasswordReset(db.app, tokenOf(m), "a brand new password")).toBe(false);
  });

  it("sends at most five links an hour", async () => {
    const m = new NoMailer(true);
    for (let i = 0; i < 7; i++) await requestPasswordReset(db.app, m, "viewer@example.test", APP);
    // Three were made in the test above within the hour.
    expect(m.outbox.length).toBe(2);
  });
});

describe("checkup notices", () => {
  let budget = "";

  beforeAll(async () => {
    await db.owner`UPDATE entitlements SET plan = 'personal_paid' WHERE tenant_id = ${home}`;
    budget = await withTenant(db.app, { tenantId: home, userId: owner }, async (tx) => {
      const [a] = await tx`INSERT INTO accounts (tenant_id, name) VALUES (${home}, 'Checking') RETURNING id`;
      const [g] = await tx`INSERT INTO categories (tenant_id, name, kind) VALUES (${home}, 'Groceries', 'variable') RETURNING id`;
      const [b] = await tx`INSERT INTO budgets (tenant_id, mode, budget_year, name, status, activated_at) VALUES (${home}, 'personal', 2027, 'Home 2027', 'active', now()) RETURNING id`;
      for (let m = 1; m <= 12; m++) {
        await tx`INSERT INTO budget_months (tenant_id, budget_id, month, category_id, planned_cents) VALUES (${home}, ${b!.id as string}, ${`2027-${String(m).padStart(2, "0")}-01`}, ${g!.id as string}, 50000)`;
      }
      for (const d of ["2027-01-10", "2027-02-10", "2027-03-10"]) {
        await tx`INSERT INTO transactions (tenant_id, account_id, posted_date, amount_cents, payee, normalized_payee, category_id, source, fingerprint)
          VALUES (${home}, ${a!.id as string}, ${d}, -70000, 'Market', 'market', ${g!.id as string}, 'manual', ${"f" + d})`;
      }
      await setScheduledCheckups(tx, await callerIn(tx, owner, home), b!.id as string, { on: true, frequency: "monthly", runDay: 5 });
      return b!.id as string;
    });
  });

  it("goes to owners and editors after a scheduled checkup, with no amounts", async () => {
    const m = new NoMailer(true);
    const r = await scheduledTick(db.app, new Date("2027-04-06T15:00:00Z"), ({ tenantId, budgetId }) => notifyCheckupReady(db.app, m, tenantId, budgetId, APP).then(() => undefined));
    expect(r.ran).toBe(1);
    expect(m.outbox.map((x) => x.to)).toEqual(["mail@example.test"]);
    const mail = m.outbox[0]!;
    expect(mail.subject).toMatch(/^Your checkup is ready: \d+ suggestions? for Home 2027$/);
    expect(mail.text).toContain(`${APP}/app/${home}/budget/${budget}`);
    expect(mail.text).not.toMatch(/\$|\d{3,}\.\d\d/);
    // A second pass in the same month runs nothing and sends nothing.
    await scheduledTick(db.app, new Date("2027-04-07T15:00:00Z"), ({ tenantId, budgetId }) => notifyCheckupReady(db.app, m, tenantId, budgetId, APP).then(() => undefined));
    expect(m.outbox.length).toBe(1);
  });

  it("sends nothing when nothing is waiting", async () => {
    await db.owner`UPDATE proposals SET status = 'replaced' WHERE budget_id = ${budget}`;
    const m = new NoMailer(true);
    expect(await notifyCheckupReady(db.app, m, home, budget, APP)).toBe(0);
    expect(m.outbox).toEqual([]);
  });
});
