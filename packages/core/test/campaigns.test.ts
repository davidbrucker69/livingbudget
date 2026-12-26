import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testDatabase, type TestDb } from "@livingbudget/db/testing";
import { SendGridMailer, type Mail, type Mailer } from "@livingbudget/connectors";
import {
  CAMPAIGNS,
  MAILING_ADDRESS,
  adminAuditLog,
  campaignCounts,
  campaignMail,
  finishAdminCheck,
  recordSignupInterest,
  resolveAdmin,
  sendCampaign,
  sendCampaignTest,
  signIn,
  signUp,
  startAdminCheck,
  unsubscribe,
  type AdminCtx,
} from "../src/index.js";

// Campaign emails: only confirmed people with an account get one, at most once; everyone can
// unsubscribe; a refused send is tried again and an unclear one is not. Made up data.

const KEY = "k".repeat(40);
const APP = "https://app.example.test";
const [FIRST, SECOND] = CAMPAIGNS.map((c) => c.key) as [string, string];
let db: TestDb;
let a: AdminCtx;
let oldKey: string | undefined;

class Box implements Mailer {
  readonly live = true;
  readonly outbox: Mail[] = [];
  constructor(private readonly fail?: (m: Mail) => string | null) {}
  async send(m: Mail) {
    const why = this.fail?.(m);
    if (why) throw new Error(why);
    this.outbox.push(m);
    return "sent" as const;
  }
}
const to = (b: Box) => b.outbox.map((m) => m.to).sort();

async function person(name: string, confirmed = true): Promise<string> {
  const id = (await signUp(db.app, { email: `${name.toLowerCase()}@example.test`, name: `${name} Smith`, password: "a long test password" }))!;
  if (confirmed) await db.owner`UPDATE users SET email_confirmed_at = now() WHERE id = ${id}`;
  return id;
}

beforeAll(async () => {
  oldKey = process.env.LB_SEAL_KEY;
  process.env.LB_SEAL_KEY = KEY;
  db = await testDatabase();
  const boss = await person("Boss", false);
  const env = { ADMIN_EMAILS: "boss@example.test" };
  const s = (await signIn(db.app, "boss@example.test", "a long test password"))!;
  const m = new Box();
  await startAdminCheck(db.app, m, boss, s.token, env);
  const token = (await finishAdminCheck(db.app, boss, s.token, /code is (\d{6})/.exec(m.outbox[0]!.text)![1]!, env))!;
  a = (await resolveAdmin(db.app, token, s.token))!;
  for (const n of ["Ann", "Ben", "Cat"]) await person(n);
  await person("Nia", false);
  const gone = await person("Gone");
  await db.owner`UPDATE users SET deleted_at = now() WHERE id = ${gone}`;
}, 60_000);

afterAll(async () => {
  if (oldKey === undefined) delete process.env.LB_SEAL_KEY;
  else process.env.LB_SEAL_KEY = oldKey;
  await db?.close();
});

describe("campaign emails", () => {
  it("carry the address, an unsubscribe link and safe copy, and need the key", () => {
    for (const c of CAMPAIGNS) {
      const m = campaignMail(c, { userId: a.userId, email: "x@example.test", name: "<b>Ann</b> Smith" }, APP);
      expect(m.text).toContain(MAILING_ADDRESS);
      expect(m.text).toContain(`${APP}/unsubscribe?t=`);
      expect(m.html).toContain(MAILING_ADDRESS);
      expect(m.html).toContain(`${APP}/unsubscribe?t=`);
      expect(m.html).toContain("Hi &lt;b&gt;Ann&lt;/b&gt;,");
      expect(m.unsubscribeUrl).toMatch(/\/api\/unsubscribe\?t=/);
      expect(m.text).not.toMatch(/\u2014|\[/);
      expect(() => campaignMail(c, { userId: a.userId, email: "x@example.test", name: null }, APP, "short")).toThrow(/not set up/);
    }
  });

  it("a test goes only to the admin and is not counted", async () => {
    const box = new Box();
    expect(await sendCampaignTest(a, box, FIRST, "boss@example.test", APP)).toBe(true);
    expect(to(box)).toEqual(["boss@example.test"]);
    expect(await campaignCounts(a, FIRST)).toEqual({ waiting: 3, sent: 0, failed: 0, unclear: 0, optedOut: 0, unconfirmed: 2 });
  });

  it("two sends at once reach each person once, and a third reaches no one", async () => {
    const box = new Box();
    await Promise.all([sendCampaign(a, box, FIRST, APP), sendCampaign(a, box, FIRST, APP)]);
    expect(to(box)).toEqual(["ann@example.test", "ben@example.test", "cat@example.test"]);
    const again = new Box();
    expect(await sendCampaign(a, again, FIRST, APP)).toEqual({ sent: 0, failed: 0, left: 0, stoppedEarly: false });
    expect(again.outbox).toEqual([]);
    expect((await adminAuditLog(a)).some((r) => r.action === "admin.campaign_send" && r.targetId === FIRST)).toBe(true);
  });

  it("the link in the email unsubscribes that person, and a changed link does not", async () => {
    const ann = (await db.owner`SELECT id FROM users WHERE email = 'ann@example.test'`)[0]!.id as string;
    const t = new URL(campaignMail(CAMPAIGNS[0]!, { userId: ann, email: "ann@example.test", name: null }, APP).unsubscribeUrl!).searchParams.get("t")!;
    const forged = `${Buffer.from(`${a.userId}.all.news`).toString("base64url")}.${t.split(".")[1]}`;
    expect(await unsubscribe(db.app, forged)).toBeNull();
    expect(await unsubscribe(db.app, t)).toEqual({ kind: "news", tenantName: "" });
    expect(await unsubscribe(db.app, t)).toEqual({ kind: "news", tenantName: "" });
    expect(await campaignCounts(a, SECOND)).toMatchObject({ waiting: 2, optedOut: 1 });
  });

  it("tries a refused send again next time, but never one that may have gone out", async () => {
    const bad = new Box((m) => (m.to.startsWith("ben") ? "SendGrid 429" : "socket hang up"));
    expect(await sendCampaign(a, bad, SECOND, APP)).toMatchObject({ sent: 0, failed: 2, left: 1 });
    expect(await campaignCounts(a, SECOND)).toMatchObject({ failed: 1, unclear: 1 });
    const good = new Box();
    expect(await sendCampaign(a, good, SECOND, APP)).toMatchObject({ sent: 1, left: 0 });
    expect(to(good)).toEqual(["ben@example.test"]);
  });

  it("the plugin email reaches only the plugin waitlist", async () => {
    const cat = (await db.owner`SELECT id FROM users WHERE email = 'cat@example.test'`)[0]!.id as string;
    const nia = (await db.owner`SELECT id FROM users WHERE email = 'nia@example.test'`)[0]!.id as string;
    const ann = (await db.owner`SELECT id FROM users WHERE email = 'ann@example.test'`)[0]!.id as string;
    for (const id of [cat, nia, ann]) await recordSignupInterest(db.app, id, "plugin");
    const key = CAMPAIGNS.find((c) => c.key.startsWith("plugin-waitlist-"))!.key;
    // Ann unsubscribed above and Nia never confirmed her email.
    expect(await campaignCounts(a, key)).toMatchObject({ waiting: 1, optedOut: 1, unconfirmed: 1 });
    const box = new Box();
    expect(await sendCampaign(a, box, key, APP)).toMatchObject({ sent: 1, left: 0 });
    expect(to(box)).toEqual(["cat@example.test"]);
    expect(box.outbox[0]!.text).toContain("because you asked to hear when the WordPress plugin was ready");
  });

  it("stops when the mail service keeps refusing, and refuses without email or an admin session", async () => {
    for (const n of ["Dee", "Eve", "Fay", "Gus"]) await person(n);
    const down = new SendGridMailer("k", { email: "x@example.test", name: "x" }, (async () => ({ ok: false, status: 503 })) as never);
    expect(await sendCampaign(a, down, FIRST, APP)).toEqual({ sent: 0, failed: 3, left: 4, stoppedEarly: true });
    await expect(sendCampaign(a, { live: false, send: async () => "not_sent" }, FIRST, APP)).rejects.toThrow(/not set up/);
    await expect(sendCampaign({ ...a, adminHash: "0".repeat(64) }, new Box(), FIRST, APP)).rejects.toThrow(/admin session/);
    await expect(db.app`SELECT * FROM campaign_sends`).rejects.toThrow(/permission denied/);
  });
});
