import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testDatabase, type TestDb } from "@livingbudget/db/testing";
import { NoMailer, type Mail, type Mailer } from "@livingbudget/connectors";
import {
  adminEmails,
  adminOverview,
  countAdminCodeRequest,
  endAdmin,
  finishAdminEmailCode,
  newAdminBrowserToken,
  resolveAdminCookie,
  signIn,
  signOut,
  signUp,
  startAdminCheck,
  finishAdminCheck,
  resolveAdmin,
  startAdminEmailCode,
} from "../src/index.js";

// Admin sign in by emailed code only (12/26/2026): no user account or password needed, the
// code is tied to the browser that asked, tries and requests are limited, and the admin
// cookie alone opens the back office. Made up data.

let db: TestDb;
const ENV = { ADMIN_EMAILS: "Boss@Example.test, ops@example.test" };

class LiveOutbox implements Mailer {
  readonly live = true;
  readonly outbox: Mail[] = [];
  async send(m: Mail) {
    this.outbox.push(m);
    return "sent" as const;
  }
}
const codeOf = (m: LiveOutbox) => /code is (\d{6})/.exec(m.outbox.at(-1)!.text)![1]!;
const wrongOf = (code: string) => (code === "000000" ? "111111" : "000000");

async function freshCodes() {
  await db.owner`UPDATE admin_challenges SET created_at = created_at - interval '2 hours'`;
  await db.owner`DELETE FROM admin_code_requests`;
}

beforeAll(async () => {
  db = await testDatabase();
}, 60_000);

afterAll(async () => {
  await db?.close();
});

describe("admin sign in by emailed code", () => {
  it("matches admin emails without case", () => {
    expect(adminEmails(ENV).has("boss@example.test")).toBe(true);
    expect(adminEmails(ENV).has("pat@example.test")).toBe(false);
  });

  it("lets an admin email with no account in, makes a passwordless row for the audit log, and the cookie alone works", async () => {
    await freshCodes();
    const browser = newAdminBrowserToken();
    const m = new LiveOutbox();
    expect(await startAdminEmailCode(db.app, m, "OPS@example.test", browser)).toBe("sent");
    expect(m.outbox[0]!.to).toBe("ops@example.test");
    expect(m.outbox[0]!.text).not.toMatch(/password/i);
    const [u] = await db.owner`SELECT password_hash FROM users WHERE email = 'ops@example.test'`;
    expect(u!.password_hash).toBeNull();
    const token = await finishAdminEmailCode(db.app, "ops@example.test", browser, codeOf(m));
    expect(token).toBeTruthy();
    const ctx = (await resolveAdminCookie(db.app, token!, ENV))!;
    expect(ctx.email).toBe("ops@example.test");
    expect((await adminOverview(ctx)).users).toBeGreaterThanOrEqual(1);
    const [stored] = await db.owner`SELECT count(*)::int AS n FROM admin_sessions WHERE token_hash = ${token!}`;
    expect(stored!.n).toBe(0);
    const [hours] = await db.owner`SELECT extract(epoch FROM (expires_at - created_at)) / 3600 AS h FROM admin_sessions WHERE token_hash = encode(sha256(convert_to(${token!}, 'UTF8')), 'hex')`;
    expect(Math.round(Number(hours!.h))).toBe(12);
    // A code works once.
    expect(await finishAdminEmailCode(db.app, "ops@example.test", browser, codeOf(m))).toBeNull();
    await endAdmin(db.app, token!);
    expect(await resolveAdminCookie(db.app, token!, ENV)).toBeNull();
  });

  it("uses the existing account of an admin email instead of making another", async () => {
    await freshCodes();
    const id = (await signUp(db.app, { email: "boss@example.test", name: "Boss", password: "a long test password" }))!;
    const browser = newAdminBrowserToken();
    const m = new LiveOutbox();
    expect(await startAdminEmailCode(db.app, m, "boss@example.test", browser)).toBe("sent");
    const token = (await finishAdminEmailCode(db.app, "boss@example.test", browser, codeOf(m)))!;
    expect((await resolveAdminCookie(db.app, token, ENV))!.userId).toBe(id);
    const [n] = await db.owner`SELECT count(*)::int AS n FROM users WHERE email = 'boss@example.test'`;
    expect(n!.n).toBe(1);
  });

  it("a code only works in the browser that asked, and only for the email it was sent to", async () => {
    await freshCodes();
    const a = newAdminBrowserToken();
    const b = newAdminBrowserToken();
    const m = new LiveOutbox();
    await startAdminEmailCode(db.app, m, "ops@example.test", a);
    expect(await finishAdminEmailCode(db.app, "ops@example.test", b, codeOf(m))).toBeNull();
    expect(await finishAdminEmailCode(db.app, "boss@example.test", a, codeOf(m))).toBeNull();
    expect(await finishAdminEmailCode(db.app, "ops@example.test", a, codeOf(m))).toBeTruthy();
  });

  it("locks a code after five wrong tries, and ends a code after 10 minutes", async () => {
    await freshCodes();
    const browser = newAdminBrowserToken();
    const m = new LiveOutbox();
    await startAdminEmailCode(db.app, m, "ops@example.test", browser);
    const code = codeOf(m);
    for (let i = 0; i < 5; i++) expect(await finishAdminEmailCode(db.app, "ops@example.test", browser, wrongOf(code))).toBeNull();
    expect(await finishAdminEmailCode(db.app, "ops@example.test", browser, code)).toBeNull();

    await freshCodes();
    const b2 = newAdminBrowserToken();
    await startAdminEmailCode(db.app, m, "ops@example.test", b2);
    await db.owner`UPDATE admin_challenges SET expires_at = now() - interval '1 minute' WHERE email = 'ops@example.test'`;
    expect(await finishAdminEmailCode(db.app, "ops@example.test", b2, codeOf(m))).toBeNull();
  });

  it("sends at most five codes an hour, and sends none when email is not set up", async () => {
    await freshCodes();
    const m = new LiveOutbox();
    for (let i = 0; i < 5; i++) expect(await startAdminEmailCode(db.app, m, "ops@example.test", newAdminBrowserToken())).toBe("sent");
    expect(await startAdminEmailCode(db.app, m, "ops@example.test", newAdminBrowserToken())).toBe("limited");
    expect(m.outbox).toHaveLength(5);
    expect(await startAdminEmailCode(db.app, new NoMailer(), "boss@example.test", newAdminBrowserToken())).toBe("no_mail");
  });

  it("counts code requests for any email, five per email in 15 minutes", async () => {
    await db.owner`DELETE FROM admin_code_requests`;
    for (let i = 0; i < 5; i++) expect(await countAdminCodeRequest(db.app, "Nobody@example.test", "203.0.113.9")).toBe(true);
    expect(await countAdminCodeRequest(db.app, "nobody@example.test", "203.0.113.9")).toBe(false);
    expect(await countAdminCodeRequest(db.app, "someone-else@example.test", "203.0.113.9")).toBe(true);
    const [plain] = await db.owner`SELECT count(*)::int AS n FROM admin_code_requests WHERE email_hash LIKE '%nobody%'`;
    expect(plain!.n).toBe(0);
  });

  it("stops working when the email is taken off ADMIN_EMAILS", async () => {
    await freshCodes();
    const browser = newAdminBrowserToken();
    const m = new LiveOutbox();
    await startAdminEmailCode(db.app, m, "ops@example.test", browser);
    const token = (await finishAdminEmailCode(db.app, "ops@example.test", browser, codeOf(m)))!;
    expect(await resolveAdminCookie(db.app, token, ENV)).not.toBeNull();
    expect(await resolveAdminCookie(db.app, token, { ADMIN_EMAILS: "boss@example.test" })).toBeNull();
    expect(await resolveAdminCookie(db.app, "not-a-token", ENV)).toBeNull();
  });

  it("older admin sessions opened from a normal login still end with that login", async () => {
    const id = ((await db.owner`SELECT id FROM users WHERE email = 'boss@example.test'`)[0]!.id as string);
    const s = (await signIn(db.app, "boss@example.test", "a long test password"))!;
    await freshCodes();
    const m = new LiveOutbox();
    expect(await startAdminCheck(db.app, m, id, s.token, ENV)).toBe("sent");
    const token = (await finishAdminCheck(db.app, id, s.token, codeOf(m), ENV))!;
    expect(await resolveAdmin(db.app, token, s.token)).not.toBeNull();
    // The old cookie still opens admin pages on its own while its login session is live.
    expect(await resolveAdminCookie(db.app, token, ENV)).not.toBeNull();
    await signOut(db.app, id, s.token);
    expect(await resolveAdminCookie(db.app, token, ENV)).toBeNull();
  });
});
