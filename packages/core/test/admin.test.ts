import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withTenant } from "@livingbudget/db";
import { testDatabase, type TestDb } from "@livingbudget/db/testing";
import { NoMailer, type Mail, type Mailer } from "@livingbudget/connectors";
import {
  adminAuditLog,
  adminEmailOf,
  adminEmails,
  adminHealth,
  adminOverview,
  adminSendPasswordReset,
  adminUser,
  adminUsers,
  adminWorkspaceAudit,
  adminWorkspaces,
  createTenant,
  endAdmin,
  finishAdminCheck,
  mailerWithFailureLog,
  recordCronRun,
  resolveAdmin,
  signIn,
  signOut,
  signUp,
  startAdminCheck,
  type AdminCtx,
} from "../src/index.js";

// The owner back office: only allowlisted logins with an emailed code get in, the admin
// session dies with the login session, the app role still cannot read across tenants, admin
// reads carry no figures or tokens, and every step is audited. Made up data.

let db: TestDb;
let adminId: string, otherId: string, home: string, shop: string;
const ENV = { ADMIN_EMAILS: "Boss@Example.test, ops@example.test" };
const APP = "https://app.example.test";

/** A mailer that keeps what it sends, and says it is live so codes go out. */
class LiveOutbox implements Mailer {
  readonly live = true;
  readonly outbox: Mail[] = [];
  async send(m: Mail) {
    this.outbox.push(m);
    return "sent" as const;
  }
}
const codeOf = (m: LiveOutbox) => /code is (\d{6})/.exec(m.outbox.at(-1)!.text)![1]!;

async function adminIn(): Promise<{ ctx: AdminCtx; session: string; token: string }> {
  const s = (await signIn(db.app, "boss@example.test", "a long test password"))!;
  const m = new LiveOutbox();
  // Earlier tests used up the hourly allowance of codes; move them back an hour.
  await db.owner`UPDATE admin_challenges SET created_at = created_at - interval '2 hours'`;
  expect(await startAdminCheck(db.app, m, adminId, s.token, ENV)).toBe("sent");
  const token = (await finishAdminCheck(db.app, adminId, s.token, codeOf(m), ENV))!;
  expect(token).toBeTruthy();
  return { ctx: (await resolveAdmin(db.app, token, s.token))!, session: s.token, token };
}

beforeAll(async () => {
  db = await testDatabase();
  adminId = (await signUp(db.app, { email: "boss@example.test", name: "Boss", password: "a long test password" }))!;
  otherId = (await signUp(db.app, { email: "pat@example.test", name: "Pat", password: "a long test password" }))!;
  home = await createTenant(db.app, otherId, { mode: "personal", name: "Pat Home", acceptTerms: true });
  shop = await createTenant(db.app, otherId, { mode: "business", name: "Pat Shop", acceptTerms: true });
  await db.owner`INSERT INTO connections (tenant_id, item_id, sealed_token, institution, status) VALUES (${home}, 'item-1', 'sealed-secret', 'First Bank', 'active')`;
  await db.owner`INSERT INTO audit_log (tenant_id, actor_user_id, action, target_type, target_id, before, after)
    VALUES (${home}, ${otherId}, 'proposal.accept', 'proposal', 'p1', '{"amountCents": 12345}', '{"amountCents": 23456}')`;
}, 60_000);

afterAll(async () => {
  await db?.close();
});

describe("who may enter", () => {
  it("reads the allowlist and matches emails without case", async () => {
    expect([...adminEmails(ENV)]).toEqual(["boss@example.test", "ops@example.test"]);
    expect(adminEmails({}).size).toBe(0);
    expect(await adminEmailOf(db.app, adminId, ENV)).toBe("boss@example.test");
    expect(await adminEmailOf(db.app, otherId, ENV)).toBeNull();
    expect(await adminEmailOf(db.app, adminId, {})).toBeNull();
  });

  it("refuses a login that is not on the allowlist", async () => {
    const s = (await signIn(db.app, "pat@example.test", "a long test password"))!;
    await expect(startAdminCheck(db.app, new LiveOutbox(), otherId, s.token, ENV)).rejects.toThrow(/not found/);
    await expect(finishAdminCheck(db.app, otherId, s.token, "123456", ENV)).rejects.toThrow(/not found/);
  });

  it("sends no code when email is not set up", async () => {
    const s = (await signIn(db.app, "boss@example.test", "a long test password"))!;
    expect(await startAdminCheck(db.app, new NoMailer(), adminId, s.token, ENV)).toBe("no_mail");
  });

  it("opens an admin session with the right code once, stores only hashes, and audits the steps", async () => {
    const s = (await signIn(db.app, "boss@example.test", "a long test password"))!;
    const m = new LiveOutbox();
    expect(await startAdminCheck(db.app, m, adminId, s.token, ENV)).toBe("sent");
    expect(m.outbox[0]!.to).toBe("boss@example.test");
    const code = codeOf(m);
    const wrong = code === "000000" ? "111111" : "000000";
    expect(await finishAdminCheck(db.app, adminId, s.token, wrong, ENV)).toBeNull();
    const token = await finishAdminCheck(db.app, adminId, s.token, code, ENV);
    expect(token).toBeTruthy();
    expect(await finishAdminCheck(db.app, adminId, s.token, code, ENV)).toBeNull();
    const [stored] = await db.owner`SELECT count(*)::int AS n FROM admin_sessions WHERE token_hash = ${token!}`;
    expect(stored!.n).toBe(0);
    const ctx = (await resolveAdmin(db.app, token!, s.token))!;
    const log = await adminAuditLog(ctx);
    expect(log.map((l) => l.action)).toEqual(expect.arrayContaining(["admin.signin", "admin.signin.wrong_code", "admin.signin.refused"]));
  });

  it("a code only works for the session that asked for it", async () => {
    const a = (await signIn(db.app, "boss@example.test", "a long test password"))!;
    const b = (await signIn(db.app, "boss@example.test", "a long test password"))!;
    const m = new LiveOutbox();
    await startAdminCheck(db.app, m, adminId, a.token, ENV);
    expect(await finishAdminCheck(db.app, adminId, b.token, codeOf(m), ENV)).toBeNull();
  });

  it("locks a code after five wrong tries", async () => {
    const s = (await signIn(db.app, "boss@example.test", "a long test password"))!;
    const m = new LiveOutbox();
    await startAdminCheck(db.app, m, adminId, s.token, ENV);
    const code = codeOf(m);
    const wrong = code === "000000" ? "111111" : "000000";
    for (let i = 0; i < 5; i++) expect(await finishAdminCheck(db.app, adminId, s.token, wrong, ENV)).toBeNull();
    expect(await finishAdminCheck(db.app, adminId, s.token, code, ENV)).toBeNull();
  });

  it("sends at most five codes an hour", async () => {
    await db.owner`UPDATE admin_challenges SET created_at = created_at - interval '2 hours'`;
    const s = (await signIn(db.app, "boss@example.test", "a long test password"))!;
    const m = new LiveOutbox();
    for (let i = 0; i < 5; i++) expect(await startAdminCheck(db.app, m, adminId, s.token, ENV)).toBe("sent");
    expect(await startAdminCheck(db.app, m, adminId, s.token, ENV)).toBe("limited");
    expect(m.outbox).toHaveLength(5);
  });

  it("the admin session ends with sign out of either kind, and the cookie pair must match", async () => {
    const one = await adminIn();
    const other = (await signIn(db.app, "boss@example.test", "a long test password"))!;
    expect(await resolveAdmin(db.app, one.token, other.token)).toBeNull();
    await endAdmin(db.app, one.token);
    expect(await resolveAdmin(db.app, one.token, one.session)).toBeNull();
    const two = await adminIn();
    await signOut(db.app, adminId, two.session);
    expect(await resolveAdmin(db.app, two.token, two.session)).toBeNull();
    await expect(adminOverview(two.ctx)).rejects.toThrow(/admin session required/);
  });

  it("admin reads refuse a made up admin hash", async () => {
    const fake: AdminCtx = { sql: db.app, adminHash: "0".repeat(64), userId: adminId };
    await expect(adminOverview(fake)).rejects.toThrow(/admin session required/);
    await expect(adminUsers(fake, null)).rejects.toThrow(/admin session required/);
  });
});

describe("what an admin sees", () => {
  it("leaves the app role's own access unchanged", async () => {
    const rows = await withTenant(db.app, { tenantId: shop }, (tx) => tx`SELECT count(*)::int AS n FROM connections`);
    expect(rows[0]!.n).toBe(0);
    await expect(db.app`SELECT * FROM admin_sessions`).rejects.toThrow(/permission denied/);
    await expect(db.app`SELECT * FROM cron_runs`).rejects.toThrow(/permission denied/);
  });

  it("counts, lists and looks up logins and workspaces with no figures or tokens", async () => {
    const { ctx } = await adminIn();
    const o = await adminOverview(ctx);
    expect(o.users).toBe(2);
    expect(o.personalWorkspaces).toBe(1);
    expect(o.businessWorkspaces).toBe(1);
    expect(o.bankLinked).toBe(1);
    expect((await adminUsers(ctx, "PAT@")).map((u) => u.email)).toEqual(["pat@example.test"]);
    const u = (await adminUser(ctx, otherId))!;
    expect(u.workspaces).toBe(2);
    expect(u.lastSignIn).not.toBeNull();
    const ws = await adminWorkspaces(ctx, { userId: otherId });
    expect(ws.map((w) => [w.name, w.role, w.bank, w.plan])).toEqual([
      ["Pat Shop", "owner", "no", "free"],
      ["Pat Home", "owner", "yes", "free"],
    ]);
    expect(JSON.stringify(ws)).not.toMatch(/sealed-secret|First Bank/);
    expect((await adminWorkspaces(ctx, { search: "shop" })).map((w) => w.id)).toEqual([shop]);
    const audit = await adminWorkspaceAudit(ctx, home);
    expect(audit.map((a) => [a.action, a.actor])).toContainEqual(["proposal.accept", "pat@example.test"]);
    expect(JSON.stringify(audit)).not.toMatch(/12345|23456/);
  });

  it("shows cron runs and mail failures on the health page", async () => {
    const { ctx } = await adminIn();
    await recordCronRun(db.app, { job: "checkups", startedAt: new Date(Date.now() - 2000), finishedAt: new Date(), outcome: "ok", counts: { ran: 2, failed: 0 } });
    await recordCronRun(db.app, { job: "checkups", startedAt: new Date(), finishedAt: new Date(), outcome: "failed", error: "x".repeat(400) });
    const failing: Mailer = {
      live: true,
      async send() {
        throw new Error("SendGrid 401");
      },
    };
    await expect(mailerWithFailureLog(failing, () => db.app).send({ to: "a@example.test", subject: "s", text: "t" })).rejects.toThrow("SendGrid 401");
    const h = await adminHealth(ctx);
    expect(h.cron.map((c) => c.outcome)).toEqual(["failed", "ok"]);
    expect(h.cron[1]!.counts).toEqual({ ran: 2, failed: 0 });
    expect(h.cron[0]!.error).toHaveLength(200);
    expect(h.mailFailures24h).toBe(1);
    expect(h.mailLastError).toBe("SendGrid 401");
    expect(h.banksActive).toBe(1);
    const cols = await db.owner`SELECT column_name FROM information_schema.columns WHERE table_name = 'mail_failures' ORDER BY ordinal_position`;
    expect(cols.map((c) => c.column_name)).toEqual(["id", "at", "error", "archived_at"]);
  });

  it("sends a password reset to a login and audits it", async () => {
    const { ctx } = await adminIn();
    const m = new LiveOutbox();
    expect(await adminSendPasswordReset(ctx, m, otherId, APP)).toBe(true);
    expect(m.outbox[0]!.to).toBe("pat@example.test");
    expect(m.outbox[0]!.text).toContain(`${APP}/reset?t=`);
    expect(await adminSendPasswordReset(ctx, m, "00000000-0000-0000-0000-000000000000", APP)).toBe(false);
    const log = await adminAuditLog(ctx);
    expect(log[0]).toMatchObject({ action: "admin.password_reset", targetType: "user", targetId: otherId, detail: { outcome: "sent" } });
  });

  it("keeps the admin audit log append-only", async () => {
    await expect(db.owner`UPDATE admin_audit_log SET action = 'x.y'`).rejects.toThrow(/cannot be changed/);
    await expect(db.owner`DELETE FROM admin_audit_log`).rejects.toThrow(/cannot be changed/);
  });
});
