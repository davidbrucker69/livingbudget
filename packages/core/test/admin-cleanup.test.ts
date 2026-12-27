import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testDatabase, type TestDb } from "@livingbudget/db/testing";
import { StripeError, type Mail, type Mailer, type Stripe } from "@livingbudget/connectors";
import {
  adminArchive,
  adminAuditList,
  adminDelete,
  adminDeleteCheck,
  adminHealth,
  adminHealthLog,
  adminLog,
  adminPeople,
  adminWorkspaceList,
  createTenant,
  finishAdminEmailCode,
  newAdminBrowserToken,
  recordCronRun,
  resolveAdminCookie,
  signIn,
  signUp,
  startAdminEmailCode,
  type AdminCtx,
} from "../src/index.js";

// Clean-up on the admin lists: find, sort, archive, restore and delete. Archive changes
// nothing for the customer; delete refuses anything paid, shared or an admin's. Made up data.

let db: TestDb;
let a: AdminCtx;
const id: Record<string, string> = {};
const ENV = { ADMIN_EMAILS: "boss@shop.co, ops@shop.co" };
const PW = "a long test password";
const NONE = { stripe: null, bank: null };

const person = async (email: string, name: string) => (id[name] = (await signUp(db.app, { email, name, password: PW }))!);
const budget = async (owner: string, name: string) => (id[name] = await createTenant(db.app, id[owner]!, { mode: "personal", name, acceptTerms: true }));

beforeAll(async () => {
  db = await testDatabase();
  const box: Mail[] = [];
  const mailer: Mailer = { live: true, send: async (m) => (box.push(m), "sent") };
  const browser = newAdminBrowserToken();
  expect(await startAdminEmailCode(db.app, mailer, "boss@shop.co", browser)).toBe("sent");
  const token = await finishAdminEmailCode(db.app, "boss@shop.co", browser, /code is (\d{6})/.exec(box[0]!.text)![1]!);
  a = (await resolveAdminCookie(db.app, token!, ENV))!;

  await person("ops@shop.co", "Ops");
  await person("test@gmail.com", "Tess");
  await person("pat@home.co", "Pat");
  await person("contest@home.co", "Connie");
  await person("payer@home.co", "Payer");
  await budget("Tess", "Tess Home");
  await budget("Pat", "Pat Home");
  await budget("Payer", "Payer Home");
  await budget("Connie", "Shared Home");
  await db.owner`UPDATE entitlements SET plan = 'personal_paid' WHERE tenant_id = ${id["Payer Home"]!}`;
  await db.owner`INSERT INTO user_tenant_memberships (user_id, tenant_id, role) VALUES (${id.Pat!}, ${id["Shared Home"]!}, 'editor')`;
}, 60_000);

afterAll(async () => {
  await db?.close();
});

const names = async (q: Parameters<typeof adminPeople>[1]) => (await adminPeople(a, q)).rows.map((r) => r.name);

describe("finding", () => {
  it("searches, sorts and pages with the full count", async () => {
    expect(await names({ search: "HOME.co", sort: "name", desc: false })).toEqual(["Connie", "Pat", "Payer"]);
    const p2 = await adminPeople(a, { search: "home.co", sort: "name", desc: false, limit: 2, page: 2 });
    expect(p2.rows.map((r) => r.name)).toEqual(["Payer"]);
    expect(p2.total).toBe(3);
    expect((await adminWorkspaceList(a, { sort: "name", desc: false })).rows.map((r) => r.name)).toEqual(["Pat Home", "Payer Home", "Shared Home", "Tess Home"]);
  });

  it("filters, and ignores a filter or sort it does not know", async () => {
    expect(await names({ show: "test" })).toEqual(["Tess"]);
    expect((await adminWorkspaceList(a, { show: "test" })).rows.map((r) => r.name)).toEqual(["Tess Home"]);
    expect((await adminWorkspaceList(a, { show: "paid" })).rows.map((r) => r.name)).toEqual(["Payer Home"]);
    expect((await adminPeople(a, { show: "x'; --", sort: "id; DROP TABLE users" })).total).toBe(6);
    await db.owner`UPDATE sessions SET created_at = now() - interval '91 days' WHERE user_id = ${id.Pat!}`;
    await db.owner`UPDATE users SET created_at = now() - interval '91 days' WHERE id = ${id.Pat!}`;
    expect(await names({ show: "quiet" })).toEqual(["Pat"]);
    await signIn(db.app, "pat@home.co", PW);
    expect(await names({ show: "quiet" })).toEqual([]);
  });

  it("needs a live admin session everywhere", async () => {
    const fake = { ...a, adminHash: "0".repeat(64) };
    for (const run of [
      () => adminPeople(fake),
      () => adminWorkspaceList(fake),
      () => adminHealthLog(fake),
      () => adminAuditList(fake),
      () => adminArchive(fake, "people", [id.Pat!], true),
      () => adminDeleteCheck(fake, "people", [id.Pat!], ENV),
      () => adminDelete(fake, "people", [id.Pat!], "DELETE", NONE, ENV),
    ])
      await expect(run()).rejects.toThrow(/admin session required/);
    await expect(db.app`SELECT * FROM admin_archives`).rejects.toThrow(/permission denied/);
  });
});

describe("archive", () => {
  it("hides a person until restored, still finds them by search, and leaves their login alone", async () => {
    expect(await adminArchive(a, "people", [id.Pat!, id.Pat!, "nonsense"], true)).toEqual([id.Pat]);
    expect(await names({})).not.toContain("Pat");
    expect(await names({ show: "archived" })).toEqual(["Pat"]);
    expect(await names({ search: "pat@" })).toEqual(["Pat"]);
    expect(await signIn(db.app, "pat@home.co", PW)).toBeTruthy();
    expect(await adminArchive(a, "people", [id.Pat!], true)).toEqual([]);
    expect(await adminArchive(a, "people", [id.Pat!], false)).toEqual([id.Pat]);
    expect(await names({})).toContain("Pat");
    expect((await adminAuditList(a, { show: "actions" })).rows.map((r) => r.action)).toEqual(["admin.restore", "admin.archive"]);
  });

  it("never hides a paid workspace, even one archived while it was free", async () => {
    expect(await adminArchive(a, "workspaces", [id["Payer Home"]!, id["Pat Home"]!], true)).toEqual([id["Pat Home"]]);
    await db.owner`UPDATE entitlements SET plan = 'personal_paid' WHERE tenant_id = ${id["Pat Home"]!}`;
    expect((await adminWorkspaceList(a)).rows.map((r) => r.name)).toContain("Pat Home");
    await db.owner`UPDATE entitlements SET plan = 'free' WHERE tenant_id = ${id["Pat Home"]!}`;
    expect((await adminWorkspaceList(a, { show: "archived" })).rows.map((r) => r.name)).toEqual(["Pat Home"]);
    await adminArchive(a, "workspaces", [id["Pat Home"]!], false);
  });

  it("archived email failures stop counting as problems", async () => {
    await db.app`SELECT lb_mail_failure_record('SendGrid 401')`;
    await recordCronRun(db.app, { job: "checkups", startedAt: new Date(), finishedAt: new Date(), outcome: "failed", error: "boom" });
    await recordCronRun(db.app, { job: "checkups", startedAt: new Date(), finishedAt: new Date(), outcome: "ok", counts: { ran: 1 } });
    const bad = await adminHealthLog(a, { show: "problems" });
    expect(bad.rows.map((r) => r.kind).sort()).toEqual(["cron", "mail"]);
    expect((await adminHealth(a)).mailFailures24h).toBe(1);
    expect(await adminArchive(a, "health", bad.rows.map((r) => r.id), true)).toHaveLength(2);
    expect((await adminHealth(a)).mailFailures24h).toBe(0);
    expect((await adminHealthLog(a)).total).toBe(1);
    expect((await adminHealthLog(a, { show: "archived" })).total).toBe(2);
  });
});

describe("delete", () => {
  it("says why something may not go", async () => {
    const why = async (kind: "people" | "workspaces", ids: string[]) => Object.fromEntries((await adminDeleteCheck(a, kind, ids, ENV)).map((i) => [i.id, i.blocked]));
    expect(await why("people", [a.userId, id.Ops!, id.Payer!, id.Connie!, id.Tess!])).toEqual({
      [a.userId]: "self",
      [id.Ops!]: "admin",
      [id.Payer!]: "billing",
      [id.Connie!]: "shared",
      [id.Tess!]: null,
    });
    expect(await why("workspaces", [id["Payer Home"]!, id["Shared Home"]!, id["Pat Home"]!])).toEqual({ [id["Payer Home"]!]: "billing", [id["Shared Home"]!]: "shared", [id["Pat Home"]!]: null });
  });

  it("keeps billing history from a plan that has ended", async () => {
    await db.owner`UPDATE entitlements SET plan = 'free' WHERE tenant_id = ${id["Payer Home"]!}`;
    await db.owner`INSERT INTO subscriptions (tenant_id, stripe_subscription_id, plan, billing_interval, stripe_status, status) VALUES (${id["Payer Home"]!}, 'sub_1', 'personal_paid', 'month', 'canceled', 'canceled')`;
    expect(await adminDelete(a, "people", [id.Payer!], "DELETE", NONE, ENV)).toEqual({ deleted: 0, skipped: 1, failed: 0 });
  });

  it("lets a test signup with a plan go, once Stripe has canceled it or never knew it", async () => {
    await person("stripe-test-1@home.co", "Checkout");
    await budget("Checkout", "Checkout Home");
    const t = id["Checkout Home"]!;
    await db.owner`UPDATE entitlements SET plan = 'personal_paid' WHERE tenant_id = ${t}`;
    await db.owner`INSERT INTO subscriptions (tenant_id, stripe_subscription_id, plan, billing_interval, stripe_status, status) VALUES (${t}, 'sub_test', 'personal_paid', 'month', 'active', 'active')`;
    expect((await adminDeleteCheck(a, "people", [id.Checkout!], ENV))[0]).toMatchObject({ workspaces: 1, plans: 1, blocked: null });
    const calls: string[] = [];
    const stripe = (code: string) => ({ request: async (m: string, p: string) => (calls.push(`${m} ${p}`), Promise.reject(new StripeError(404, code))) }) as unknown as Stripe;
    expect(await adminDelete(a, "people", [id.Checkout!], "DELETE", { stripe: stripe("api_error"), bank: null }, ENV)).toEqual({ deleted: 0, skipped: 0, failed: 1 });
    expect(await names({ search: "stripe-test" })).toEqual(["Checkout"]);
    expect(await adminDelete(a, "people", [id.Checkout!], "DELETE", { stripe: stripe("resource_missing"), bank: null }, ENV)).toEqual({ deleted: 1, skipped: 0, failed: 0 });
    expect(calls).toEqual(["DELETE /v1/subscriptions/sub_test", "DELETE /v1/subscriptions/sub_test"]);
    expect(await names({ search: "stripe-test" })).toEqual([]);
  });

  it("needs DELETE typed in", async () => {
    await expect(adminDelete(a, "people", [id.Tess!], "delete", NONE, ENV)).rejects.toThrow(/Nothing was deleted/);
    expect(await names({ search: "tess" })).toEqual(["Tess"]);
  });

  it("deletes a person with their budget, keeps the rest, and logs it without the email", async () => {
    await adminArchive(a, "people", [id.Tess!], true);
    expect(await adminDelete(a, "people", [id.Tess!, id.Connie!, id.Ops!], "DELETE", NONE, ENV)).toEqual({ deleted: 1, skipped: 2, failed: 0 });
    expect(await signIn(db.app, "test@gmail.com", PW)).toBeNull();
    expect((await adminPeople(a, { show: "archived" })).total).toBe(0);
    expect((await adminWorkspaceList(a)).rows.map((r) => r.name)).not.toContain("Tess Home");
    const [closed] = await db.owner`SELECT reason FROM closed_tenants WHERE tenant_id = ${id["Tess Home"]!}`;
    expect(closed!.reason).toBe("admin_deleted");
    const log = (await adminAuditList(a, { search: id.Tess! })).rows;
    expect(log.map((l) => l.action)).toContain("admin.delete");
    expect(JSON.stringify(log)).not.toContain("test@gmail.com");
  });

  it("deletes one archived workspace and leaves its owner", async () => {
    await adminArchive(a, "workspaces", [id["Pat Home"]!], true);
    expect(await adminDelete(a, "workspaces", [id["Pat Home"]!], "DELETE", NONE, ENV)).toEqual({ deleted: 1, skipped: 0, failed: 0 });
    expect(await names({ search: "pat@" })).toEqual(["Pat"]);
  });

  it("leaves a budget as it was when its bank link cannot be removed", async () => {
    await budget("Pat", "Linked Home");
    await db.owner`INSERT INTO connections (tenant_id, item_id, sealed_token, institution, status) VALUES (${id["Linked Home"]!}, 'item-9', 'sealed', 'First Bank', 'active')`;
    expect((await adminDeleteCheck(a, "people", [id.Pat!], ENV))[0]).toMatchObject({ workspaces: 1, banks: 1, blocked: null });
    expect(await adminDelete(a, "people", [id.Pat!], "DELETE", NONE, ENV)).toEqual({ deleted: 0, skipped: 0, failed: 1 });
    expect((await adminWorkspaceList(a, { search: "linked" })).total).toBe(1);
  });

  it("cannot archive or delete the admin log", async () => {
    await adminLog(a, "admin.view", { type: "page", id: "/admin" });
    const before = (await adminAuditList(a)).total;
    expect(before).toBeGreaterThan(5);
    await expect(db.app`SELECT * FROM lb_admin_archive(${a.adminHash}, 'audit', ${["1"]}, true)`).rejects.toThrow(/unknown kind/);
    await expect(db.owner`DELETE FROM admin_audit_log`).rejects.toThrow(/cannot be changed/);
    expect((await adminAuditList(a)).total).toBe(before);
  });
});
