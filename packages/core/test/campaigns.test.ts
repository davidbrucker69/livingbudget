import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testDatabase, type TestDb } from "@livingbudget/db/testing";
import { SendGridMailer, type Mail, type Mailer } from "@livingbudget/connectors";
import {
  AUTOMATION_STARTERS,
  MAILING_ADDRESS,
  STARTERS,
  addAutomationStarter,
  adminArchive,
  adminDelete,
  adminDeleteCheck,
  adminAuditLog,
  allResults,
  archiveEmails,
  audience,
  audienceCounts,
  automation,
  campaignMail,
  checkEmail,
  cleanRules,
  createEmail,
  deleteContacts,
  deleteEmails,
  deleteSegments,
  draftForUnopened,
  emailImage,
  emailReport,
  finishAdminCheck,
  getEmail,
  importPeople,
  listEmails,
  moveEmail,
  newsConfirm,
  newsSignup,
  noResults,
  readPeople,
  readTrackToken,
  recordClick,
  recordMailEvents,
  recordOpen,
  recordSignupInterest,
  resolveAdmin,
  runDueEmails,
  saveAutomation,
  saveEmail,
  saveEmailImage,
  saveSegment,
  scheduleEmail,
  segments,
  sendCampaignTest,
  signIn,
  signUp,
  startAdminCheck,
  switchAutomation,
  tagPeople,
  unsubscribe,
  unsubscribePeople,
  untagPeople,
  type AdminCtx,
  type Email,
} from "../src/index.js";

// Campaign emails: only confirmed people who have not unsubscribed get one, at most once, and
// only after an admin says so. Made up data; one story told in order.

const KEY = "k".repeat(40);
const APP = "https://app.example.test";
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
const run = (b: Mailer) => runDueEmails(db.app, b, APP);
const at = (name: string) => `${name}@example.test`;

async function person(name: string, confirmed = true): Promise<string> {
  const id = (await signUp(db.app, { email: at(name.toLowerCase()), name: `${name} Smith`, password: "a long test password" }))!;
  if (confirmed) await db.owner`UPDATE users SET email_confirmed_at = now() WHERE id = ${id}`;
  return id;
}
const idOf = async (email: string) => (await audience(a, { search: email })).people[0]!.id;
const byKey = async (key: string) => (await listEmails(a)).find((e) => e.key === key)!;
async function draft(subject: string, segmentId: string | null = null, more: Record<string, unknown> = {}): Promise<Email> {
  const id = await createEmail(a, { from: "letter" });
  await saveEmail(a, id, { name: subject, subject, blocks: [{ t: "text", text: "Hi {first name}, hello." }, { t: "button", label: "Go", url: "/app" }], segmentId, ...more }, APP);
  return getEmail(a, id);
}
const trackOf = (m: Mail, kind: "o" | "c") => new RegExp(`/api/e/${kind}/([A-Za-z0-9_.-]+)`).exec(m.html!)![1]!;

beforeAll(async () => {
  oldKey = process.env.LB_SEAL_KEY;
  process.env.LB_SEAL_KEY = KEY;
  db = await testDatabase();
  const boss = await person("Boss", false);
  const env = { ADMIN_EMAILS: at("boss") };
  const s = (await signIn(db.app, at("boss"), "a long test password"))!;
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

describe("what an email says", () => {
  const e = { key: "x", subject: "Hi {first name}", subjectB: "", preview: "", why: "", blocks: [{ t: "text" as const, text: "Hi {first name},\n\nA **bold** [link](/app) and [bad](javascript:alert(1))." }] };

  it("carries the address, an unsubscribe link and safe words, and needs the key", async () => {
    for (const c of [e, ...(await listEmails(a))]) {
      const m = campaignMail(c, { memberId: a.userId, email: at("x"), name: "<b>Ann</b> Smith" }, APP);
      expect(m.text).toContain(MAILING_ADDRESS);
      expect(m.text).toContain(`${APP}/unsubscribe?t=`);
      expect(m.html).toContain(MAILING_ADDRESS);
      expect(m.html).toContain(`${APP}/unsubscribe?t=`);
      expect(m.html).toContain("Hi &lt;b&gt;Ann&lt;/b&gt;,");
      expect(m.html).not.toContain("javascript:");
      expect(m.unsubscribeUrl).toMatch(/\/api\/unsubscribe\?t=/);
      expect(m.text).not.toMatch(/\u2014/);
      expect(() => campaignMail(c, { memberId: a.userId, email: at("x"), name: null }, APP, { track: true, sealKey: "short" })).toThrow(/not set up/);
    }
    const m = campaignMail(e, { memberId: a.userId, email: at("x"), name: null }, APP);
    expect(m.subject).toBe("Hi");
    expect(m.text).toMatch(/^Hi,\n\nA bold link \(https:\/\/app\.example\.test\/app\)/);
    expect(m.html).toContain("<strong>bold</strong>");
    expect(trackOf(m, "c")).toBeTruthy();
    const test = campaignMail(e, { memberId: a.userId, email: at("x"), name: null }, APP, { track: false });
    expect(test.html).not.toContain("/api/e/");
    expect(test.ids).toBeUndefined();
  });

  it("is checked before it can go out", () => {
    const words = { subject: "Hello", subjectB: "", preview: "p", why: "", blocks: e.blocks };
    const stops = (w: Partial<typeof words>) => checkEmail({ ...words, blocks: [{ t: "text", text: "ok" }], ...w }, APP).filter((c) => c.level === "stop").length;
    expect(stops({})).toBe(0);
    expect(stops({ subject: "" })).toBe(1);
    expect(stops({ blocks: [] })).toBe(1);
    expect(stops({ blocks: e.blocks })).toBe(1);
    expect(checkEmail({ ...words, blocks: [{ t: "button", label: "Go", url: "http://x.test" }, { t: "text", text: "ok" }] }, APP).some((c) => c.level === "stop")).toBe(true);
    expect(stops({ subject: `Our ${"paten"}ted way` })).toBe(1);
    expect(stops({ subject: "Patent pending" })).toBe(0);
    for (const s of AUTOMATION_STARTERS) for (const m of s.emails) expect(checkEmail({ ...words, subject: m.subject, preview: m.preview, blocks: m.blocks }, APP)).toEqual([]);
    expect(STARTERS.length).toBeGreaterThan(2);
    // A layout nobody has written in yet cannot go out.
    for (const s of STARTERS) expect(checkEmail({ ...words, ...s.words, subject: "Hello" }, APP).some((c) => c.level === "stop" && c.message.startsWith("Write your own"))).toBe(true);
  });

  it("links that count cannot be changed to lead somewhere else", async () => {
    const t = trackOf(campaignMail({ ...e, blocks: [{ t: "button", label: "Go", url: "/app" }] }, { memberId: a.userId, email: at("x"), name: null }, APP), "c");
    expect(await recordClick(db.app, t, false)).toBe(`${APP}/app`);
    const forged = `${Buffer.from(JSON.stringify(["x", a.userId, "https://evil.test"])).toString("base64url")}.${t.split(".")[1]}`;
    expect(readTrackToken(forged)).toBeNull();
    expect(await recordClick(db.app, forged)).toBeNull();
  });
});

describe("sending", () => {
  it("starts with the emails already written, as drafts for the right people", async () => {
    const jan = await byKey("new-year-2027-1");
    expect(jan).toMatchObject({ status: "draft", subject: "Start the year from what you really spend" });
    expect(checkEmail(jan, APP)).toEqual([]);
    expect((await audienceCounts(a, jan.segmentId)).subscribed).toBe(3);
    const cat = await idOf(at("cat"));
    await recordSignupInterest(db.app, cat, "plugin");
    expect((await audienceCounts(a, (await byKey("plugin-waitlist-1")).segmentId)).subscribed).toBe(1);
  });

  it("a test goes only to the admin and is not counted", async () => {
    const box = new Box();
    const jan = await byKey("new-year-2027-1");
    expect(await sendCampaignTest(a, box, jan.id, at("boss"), APP)).toBe(true);
    expect(to(box)).toEqual([at("boss")]);
    expect((await allResults(a)).get(jan.key)).toBeUndefined();
  });

  it("nothing goes out until an admin sends it, then each person gets one copy even with two runs at once", async () => {
    const jan = await byKey("new-year-2027-1");
    const box = new Box();
    await run(box);
    expect(box.outbox).toEqual([]);
    await scheduleEmail(a, box, jan.id, null, APP);
    await expect(scheduleEmail(a, box, jan.id, null, APP)).rejects.toThrow(/already sent/);
    await expect(saveEmail(a, jan.id, { subject: "x" }, APP)).rejects.toThrow(/not a draft/);
    await Promise.all([run(box), run(box)]);
    expect(to(box)).toEqual([at("ann"), at("ben"), at("cat")]);
    expect(await getEmail(a, jan.id)).toMatchObject({ status: "sent", sentTo: "People with an account" });
    const again = new Box();
    await run(again);
    expect(again.outbox).toEqual([]);
    expect((await adminAuditLog(a)).some((r) => r.action === "admin.campaign_send" && r.targetId === jan.id)).toBe(true);
  });

  it("someone who already got an email under the old page never gets it twice", async () => {
    const e = await draft("Old one");
    const ann = await idOf(at("ann"));
    await db.owner`INSERT INTO campaign_sends (campaign, user_id, status) VALUES (${e.key}, ${ann}, 'sent')`;
    const box = new Box();
    await scheduleEmail(a, box, e.id, null, APP);
    await run(box);
    expect(to(box)).toEqual([at("ben"), at("cat")]);
  });

  it("waits for its time, and can be called back before it", async () => {
    const e = await draft("Later");
    const box = new Box();
    await expect(scheduleEmail(a, box, e.id, new Date(Date.now() - 1000), APP)).rejects.toThrow(/passed/);
    await scheduleEmail(a, box, e.id, new Date(Date.now() + 3_600_000), APP);
    await run(box);
    expect(box.outbox).toEqual([]);
    expect(await deleteEmails(a, [e.id])).toBe(0);
    await moveEmail(a, e.id, "unschedule");
    expect((await getEmail(a, e.id)).status).toBe("draft");
    await scheduleEmail(a, box, e.id, new Date(Date.now() + 3_600_000), APP);
    await db.owner`UPDATE emails SET scheduled_at = now() WHERE id = ${e.id}`;
    await run(box);
    expect(box.outbox).toHaveLength(3);
  });

  it("can be paused, resumed and stopped part way", async () => {
    const e = await draft("Pause");
    const box = new Box();
    await scheduleEmail(a, box, e.id, null, APP);
    await runDueEmails(db.app, box, APP, { max: 1 });
    await moveEmail(a, e.id, "pause");
    await run(box);
    expect(box.outbox).toHaveLength(1);
    await moveEmail(a, e.id, "resume");
    await runDueEmails(db.app, box, APP, { max: 1 });
    await moveEmail(a, e.id, "pause");
    await moveEmail(a, e.id, "stop");
    await run(box);
    expect(box.outbox).toHaveLength(2);
    expect((await emailReport(a, e.key)).total).toMatchObject({ sent: 2, waiting: 0 });
  });

  it("tries a refused address three times, never one that may have gone out, and waits out a mail service problem", async () => {
    const e = await draft("Trouble");
    const bad = new Box((m) => (m.to.startsWith("ben") ? "SendGrid 400" : m.to.startsWith("cat") ? "socket hang up" : null));
    await scheduleEmail(a, bad, e.id, null, APP);
    expect(await run(bad)).toEqual({ sent: 1, failed: 2, stoppedEarly: false });
    expect((await emailReport(a, e.key)).total).toMatchObject({ sent: 1, unclear: 1, waiting: 1 });
    await run(bad);
    expect((await getEmail(a, e.id)).status).toBe("sending");
    await run(bad);
    expect((await getEmail(a, e.id)).status).toBe("sent");
    expect((await emailReport(a, e.key)).total).toMatchObject({ sent: 1, failed: 1, unclear: 1, waiting: 0 });

    const f = await draft("Limit");
    const down = new SendGridMailer("k", { email: at("x"), name: "x" }, (async () => ({ ok: false, status: 429 })) as never);
    await scheduleEmail(a, down, f.id, null, APP);
    for (let i = 0; i < 5; i++) expect(await run(down)).toEqual({ sent: 0, failed: 0, stoppedEarly: true });
    const box = new Box();
    await run(box);
    expect(box.outbox).toHaveLength(3);
  });

  it("splits two subjects evenly", async () => {
    await person("Dee");
    const e = await draft("One", null, { subjectB: "Two" });
    const box = new Box();
    await scheduleEmail(a, box, e.id, null, APP);
    await run(box);
    expect(box.outbox.map((m) => m.subject).sort()).toEqual(["One", "One", "Two", "Two"]);
    expect((await emailReport(a, e.key)).variants.map((v) => v.results.sent)).toEqual([2, 2]);
  });

  it("refuses without email, without words, with no one to send to, or without an admin session", async () => {
    const e = await draft("No");
    await expect(scheduleEmail(a, { live: false, send: async () => "not_sent" }, e.id, null, APP)).rejects.toThrow(/not set up/);
    const blank = await createEmail(a, { from: "letter" });
    await expect(scheduleEmail(a, new Box(), blank, null, APP)).rejects.toThrow(/subject/);
    const none = await saveSegment(a, null, "None", { match: "all", rules: [{ field: "tag", op: "is", value: "nobody" }] });
    await expect(scheduleEmail(a, new Box(), (await draft("Empty", none)).id, null, APP)).rejects.toThrow(/Nobody/);
    const fake = { ...a, adminHash: "0".repeat(64) };
    await expect(listEmails(fake)).rejects.toThrow(/admin session/);
    await expect(audience(fake)).rejects.toThrow(/admin session/);
    await expect(db.app`SELECT * FROM campaign_sends`).rejects.toThrow(/permission denied/);
    await expect(db.app`SELECT * FROM news_members`).rejects.toThrow(/permission denied/);
    expect(await db.app`SELECT * FROM emails`).toEqual([]);
    await expect(db.app`INSERT INTO news_contacts (email, source) VALUES ('x@example.test', 'form')`).rejects.toThrow(/row-level security/);
  });
});

describe("the audience", () => {
  it("reads people from a file, with or without column names", () => {
    expect(readPeople([["Email", "First Name", "Last Name"], ["A@x.test", "Al", "Bo"], ["nope", "x", ""], ["", "", ""]])).toEqual({ people: [{ email: "a@x.test", name: "Al Bo" }], bad: 1 });
    expect(readPeople([["a@x.test"], ["Cy", "c@x.test"]]).people).toEqual([{ email: "a@x.test", name: "" }, { email: "c@x.test", name: "Cy" }]);
  });

  it("adds people who asked, and leaves out unsubscribed people and Budget Checkup leads", async () => {
    await db.app`SELECT lb_tool_lead_add(${at("lead")}, 'Lee', 'personal', 1, 1, 1, 1, 1)`;
    await expect(importPeople(a, [[at("zoe")]], { agreed: false, source: "import" })).rejects.toThrow(/Check the box/);
    expect(await importPeople(a, [[at("zoe"), "Zoe"], [at("ZOE")], [at("ann")], [at("lead")], ["?"]], { agreed: true, source: "import", tag: "fair" })).toEqual({ added: 1, already: 1, blocked: 0, leads: 1, bad: 1 });
    expect((await audience(a, { tag: "fair" })).people.map((p) => p.email).sort()).toEqual([at("ann"), at("zoe")]);
    await unsubscribePeople(a, [await idOf(at("zoe"))]);
    expect(await importPeople(a, [[at("zoe")]], { agreed: true, source: "import" })).toMatchObject({ added: 0, blocked: 1 });
    // Deleting the contact does not forget that the person said no.
    expect(await deleteContacts(a, [await idOf(at("zoe")), await idOf(at("ann"))])).toEqual({ deleted: 1, accounts: 1 });
    expect(await importPeople(a, [[at("zoe")]], { agreed: true, source: "import" })).toMatchObject({ added: 0, blocked: 1 });
  });

  it("segments pick people by rule, and an unfinished rule is refused", async () => {
    const count = async (match: string, ...rules: [string, string, string][]) => {
      const id = await saveSegment(a, null, "T", { match, rules: rules.map(([field, op, value]) => ({ field, op, value })) });
      const n = (await audienceCounts(a, id)).subscribed;
      await deleteSegments(a, [id]);
      return n;
    };
    const all = (await audienceCounts(a)).subscribed;
    expect(all).toBe(4);
    expect(await count("all", ["tag", "is", "fair"])).toBe(1);
    expect(await count("all", ["tag", "not", "fair"])).toBe(3);
    expect(await count("any", ["tag", "is", "fair"], ["interest", "is", "plugin"])).toBe(2);
    expect(await count("all", ["tag", "is", "fair"], ["interest", "is", "plugin"])).toBe(0);
    expect(await count("all", ["plan", "is", "free"])).toBe(4);
    expect(await count("all", ["plan", "is", "paid"])).toBe(0);
    expect(await count("all", ["joined", "is", "1"], ["seen", "not", "30"], ["workspace", "not", "business"], ["got", "is", "any"], ["opened", "not", "any"], ["clicked", "not", "any"])).toBe(4);
    for (const bad of [{ rules: [] }, { rules: [{ field: "tag", op: "is", value: "" }] }, { rules: [{ field: "joined", op: "is", value: "x" }] }, { rules: [{ field: "constructor", op: "is", value: "x" }] }]) expect(() => cleanRules(bad)).toThrow();
  });

  it("a segment in use by an unsent email cannot be deleted", async () => {
    const id = await saveSegment(a, null, "Busy", { match: "all", rules: [{ field: "tag", op: "is", value: "fair" }] });
    const e = await draft("Uses it", id);
    expect(await deleteSegments(a, [id])).toEqual({ deleted: 0, inUse: ["Busy"] });
    const box = new Box();
    await scheduleEmail(a, box, e.id, null, APP);
    await run(box);
    expect(to(box)).toEqual([at("ann")]);
    expect(await deleteSegments(a, [id])).toEqual({ deleted: 1, inUse: [] });
    expect((await getEmail(a, e.id)).sentTo).toBe("Busy");
  });

  it("people join the list only by the link in their email", async () => {
    const box = new Box();
    await newsSignup(db.app, box, { email: at("Eli"), name: "Eli", ip: "1.1.1.1" }, APP);
    await newsSignup(db.app, box, { email: at("eli"), name: "Eli", ip: "1.1.1.1" }, APP);
    await newsSignup(db.app, box, { email: at("ann"), name: "", ip: "1.1.1.1" }, APP);
    expect(to(box)).toEqual([at("eli")]);
    expect((await audience(a, { search: "eli" })).people[0]!.status).toBe("unconfirmed");
    const t = new URL(/https:\S+confirm\?t=\S+/.exec(box.outbox[0]!.text)![0]).searchParams.get("t")!;
    expect(await newsConfirm(db.app, "x".repeat(43))).toBe(false);
    expect(await newsConfirm(db.app, t)).toBe(true);
    expect(await newsConfirm(db.app, t)).toBe(false);
    expect((await audience(a, { search: "eli" })).people[0]).toMatchObject({ status: "subscribed", kind: "contact" });
    for (let i = 0; i < 12; i++) await newsSignup(db.app, box, { email: at(`spam${i}`), name: "", ip: "1.1.1.1" }, APP);
    expect(box.outbox.length).toBeLessThanOrEqual(10);
  });

  it("a contact who opens an account keeps their tags and gets no second copy", async () => {
    const eli = await idOf(at("eli"));
    await tagPeople(a, [eli], "early");
    const e = await draft("Move", null);
    const box = new Box();
    await scheduleEmail(a, box, e.id, null, APP);
    await runDueEmails(db.app, box, APP, { max: 1 });
    const account = await person("Eli", false);
    const hit = (await audience(a, { search: "eli" })).people;
    expect(hit).toHaveLength(1);
    expect(hit[0]).toMatchObject({ id: account, kind: "account", status: "subscribed", tags: ["early"] });
    await run(box);
    expect(to(box).filter((x) => x === at("eli"))).toEqual([at("eli")]);
    await untagPeople(a, [account], "early");
    expect((await audience(a, { search: "eli" })).people[0]!.tags).toEqual([]);
  });

  it("deleting a login removes its contact too", async () => {
    const id = await idOf(at("eli"));
    await db.owner`UPDATE users SET deleted_at = now(), email = 'gone@deleted.invalid' WHERE id = ${id}`;
    expect((await audience(a, { search: "eli" })).total).toBe(0);
    expect(await db.owner`SELECT 1 FROM news_contacts WHERE email = ${at("eli")}`).toHaveLength(0);
  });
});

describe("after it goes out", () => {
  it("counts opens, clicks, bounces and unsubscribes, and stops mail to people who left", async () => {
    const e = await draft("Report");
    const box = new Box();
    await scheduleEmail(a, box, e.id, null, APP);
    await run(box);
    const mail = (n: string) => box.outbox.find((m) => m.to === at(n))!;
    await recordOpen(db.app, trackOf(mail("ann"), "o"));
    await recordOpen(db.app, trackOf(mail("ann"), "o"));
    expect(await recordClick(db.app, trackOf(mail("ben"), "c"))).toBe(`${APP}/app`);
    const ids = mail("cat").ids!;
    await recordMailEvents(db.app, [{ kind: "bounce", campaign: ids.lb_campaign!, member: ids.lb_member! }]);
    const t = new URL(mail("dee").unsubscribeUrl!).searchParams.get("t")!;
    const forged = `${Buffer.from(`${a.userId}.all.news`).toString("base64url")}.${t.split(".")[1]}`;
    expect(await unsubscribe(db.app, forged)).toBeNull();
    expect(await unsubscribe(db.app, t)).toEqual({ kind: "news", tenantName: "" });
    expect(await unsubscribe(db.app, t)).toEqual({ kind: "news", tenantName: "" });
    const r = await emailReport(a, e.key);
    expect(r.total).toEqual({ ...noResults(), sent: 4, delivered: 2, opened: 2, clicked: 1, bounced: 1, unsubscribed: 1 });
    expect(r.links).toEqual([{ url: `${APP}/app`, people: 1, clicks: 1 }]);
    expect(r.people.find((p) => p.email === at("ann"))).toMatchObject({ opens: 2, opened: true });
    expect(await audienceCounts(a)).toMatchObject({ subscribed: 2, bounced: 1, unsubscribed: 1 });

    const next = new Box();
    const again = await getEmail(a, await draftForUnopened(a, e.id));
    expect((await segments(a)).some((s) => s.id === again.segmentId)).toBe(true);
    await expect(scheduleEmail(a, next, again.id, null, APP)).rejects.toThrow(/Nobody/);
  });

  it("someone who unsubscribes while waiting in line is skipped, and may join again", async () => {
    const e = await draft("Skip");
    const box = new Box();
    await scheduleEmail(a, box, e.id, null, APP);
    await runDueEmails(db.app, box, APP, { max: 0 });
    await unsubscribePeople(a, [await idOf(at("ben"))]);
    await run(box);
    expect(to(box)).toEqual([at("ann")]);
    const mail = new Box();
    await newsSignup(db.app, mail, { email: at("ben"), name: "", ip: "2.2.2.2" }, APP);
    expect(await newsConfirm(db.app, /confirm\?t=(\S+)/.exec(mail.outbox[0]!.text)![1]!)).toBe(true);
    expect((await audience(a, { search: "ben" })).people[0]!.status).toBe("subscribed");
  });
});

describe("automations", () => {
  it("take in only new people, send in order, and stop when turned off", async () => {
    const id = await addAutomationStarter(a, "welcome");
    const box = new Box();
    await run(box);
    await switchAutomation(a, box, id, true, APP);
    await expect(createEmail(a, { from: "letter", kind: "step", automationId: id })).rejects.toThrow(/Turn the automation off/);
    const w = await automation(a, id);
    await expect(saveEmail(a, w.steps[0]!.id, { subject: "" }, APP)).rejects.toThrow(/Not saved/);
    const fay = await person("Fay");
    await run(box);
    expect(box.outbox).toEqual([]);
    const later = async (days: number) => {
      await db.owner`UPDATE users SET email_confirmed_at = email_confirmed_at - make_interval(days => ${days}) WHERE id = ${fay}`;
      await db.owner`UPDATE campaign_sends SET sent_at = sent_at - make_interval(days => ${days}) WHERE user_id = ${fay}`;
      await db.owner`UPDATE email_automations SET activated_at = activated_at - make_interval(days => ${days})`;
      await db.owner`UPDATE emails SET created_at = created_at - make_interval(days => ${days})`;
    };
    await db.owner`UPDATE users SET email_confirmed_at = now() - interval '30 days' WHERE email <> ${at("fay")} AND email_confirmed_at IS NOT NULL`;
    await later(1);
    await run(box);
    await run(box);
    expect(box.outbox.map((m) => [m.to, m.subject])).toEqual([[at("fay"), "Your first budget, one step at a time"]]);
    await later(2);
    await run(box);
    expect(box.outbox).toHaveLength(2);
    await switchAutomation(a, box, id, false, APP);
    await later(4);
    await run(box);
    expect(box.outbox).toHaveLength(2);
  });

  it("start on a tag, or when someone goes quiet and has not come back", async () => {
    const make = async (raw: Record<string, unknown>) => {
      const id = await saveAutomation(a, null, { name: "T", ...raw });
      const step = await createEmail(a, { from: "letter", kind: "step", automationId: id });
      await saveEmail(a, step, { subject: String(raw.trigger), blocks: [{ t: "text", text: "x" }], delayDays: 0 }, APP);
      await switchAutomation(a, new Box(), id, true, APP);
      return id;
    };
    await tagPeople(a, [await idOf(at("ann"))], "vip");
    const tagId = await make({ trigger: "tag", tag: "vip" });
    await make({ trigger: "quiet", days: "30" });
    const box = new Box();
    await run(box);
    expect(box.outbox).toEqual([]);
    await tagPeople(a, [await idOf(at("fay"))], "vip");
    await signIn(db.app, at("ann"), "a long test password");
    await signIn(db.app, at("ben"), "a long test password");
    await db.owner`UPDATE sessions SET created_at = now() - interval '31 days', last_seen_at = now() - interval '30 days' WHERE user_id = ${await idOf(at("ann"))}`;
    await db.owner`UPDATE email_automations SET activated_at = activated_at - interval '1 minute' WHERE trigger = 'quiet'`;
    await run(box);
    expect(box.outbox.map((m) => [m.to, m.subject]).sort()).toEqual([[at("ann"), "quiet"], [at("fay"), "tag"]]);
    await expect(saveAutomation(a, tagId, { name: "T", trigger: "account" })).rejects.toThrow(/Turn the automation off/);
  });
});

describe("tidying up", () => {
  it("archives, brings back and deletes, and finds by name", async () => {
    const e = await draft("Find me 100%");
    expect((await listEmails(a, { search: "me 100%" })).map((x) => x.id)).toEqual([e.id]);
    expect(await archiveEmails(a, [e.id, "nonsense"], true)).toEqual([e.id]);
    expect((await listEmails(a, { search: "Find me" })).length).toBe(0);
    expect((await listEmails(a, { archived: true })).map((x) => x.id)).toEqual([e.id]);
    await expect(scheduleEmail(a, new Box(), e.id, null, APP)).rejects.toThrow();
    expect(await adminArchive(a, "campaigns", [e.id], false)).toEqual([e.id]);
    const sent = (await listEmails(a, { status: "sent" }))[0]!;
    expect((await adminDeleteCheck(a, "campaigns", [e.id, sent.id])).map((i) => i.blocked)).toEqual([null, "sent"]);
    await expect(adminDelete(a, "campaigns", [e.id], "yes", { stripe: null, bank: null })).rejects.toThrow(/Type DELETE/);
    expect(await adminDelete(a, "campaigns", [e.id, sent.id], "DELETE", { stripe: null, bank: null })).toEqual({ deleted: 1, skipped: 1, failed: 0 });
    await expect(getEmail(a, e.id)).rejects.toThrow(/not found/);
  });

  it("keeps pictures, by what they are and not their name", async () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
    const path = await saveEmailImage(a, "a.png", png);
    const got = (await emailImage(db.app, path.split("/").pop()!))!;
    expect(got.mime).toBe("image/png");
    expect([...got.bytes]).toEqual([...png]);
    await expect(saveEmailImage(a, "x.png", new TextEncoder().encode("<svg onload=alert(1)>"))).rejects.toThrow(/PNG/);
  });
});
