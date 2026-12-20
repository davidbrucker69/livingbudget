import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withTenant, type Tx } from "@livingbudget/db";
import { testDatabase, type TestDb } from "@livingbudget/db/testing";
import { NoMailer } from "@livingbudget/connectors";
import {
  acceptInvite,
  callerIn,
  changeMemberRole,
  createTenant,
  inviteMember,
  leaveTenant,
  listInvites,
  listMembers,
  peekInvite,
  removeMember,
  revokeInvite,
  signUp,
  type Caller,
} from "../src/index.js";

// Shared budgets: invites go by email, work once for the invited email only, and roles follow
// the owner > co-owner > others order. Free stays single member. Made up data.

let db: TestDb;
let owner: string, partner: string, teen: string, stranger: string, home: string, free: string;
const APP = "https://app.example.test";

beforeAll(async () => {
  db = await testDatabase();
  owner = (await signUp(db.app, { email: "owner@members.test", name: "Pat", password: "a long test password" }))!;
  partner = (await signUp(db.app, { email: "partner@members.test", name: "Sam", password: "a long test password" }))!;
  teen = (await signUp(db.app, { email: "teen@members.test", name: null, password: "a long test password" }))!;
  stranger = (await signUp(db.app, { email: "stranger@members.test", name: null, password: "a long test password" }))!;
  home = await createTenant(db.app, owner, { mode: "personal", name: "Home", acceptTerms: true });
  free = await createTenant(db.app, owner, { mode: "personal", name: "Free home", acceptTerms: true });
  await db.owner`UPDATE entitlements SET plan = 'personal_paid' WHERE tenant_id = ${home}`;
}, 60_000);

afterAll(async () => {
  await db?.close();
});

const as = <T>(userId: string, tenantId: string, fn: (tx: Tx, c: Caller) => Promise<T>) =>
  withTenant(db.app, { userId, tenantId }, async (tx) => fn(tx, await callerIn(tx, userId, tenantId)));
const tokenOf = (m: NoMailer) => /invite\?t=([A-Za-z0-9_-]+)/.exec(m.outbox.at(-1)!.text)![1]!;

describe("invites", () => {
  it("Free stays single member", async () => {
    await expect(as(owner, free, (tx, c) => inviteMember(tx, c, new NoMailer(true), { email: "partner@members.test", role: "editor" }, APP))).rejects.toThrow(/not found/);
  });

  it("an owner invites by email, the link is peeked, and only the invited email can take it, once", async () => {
    const m = new NoMailer(true);
    const out = await as(owner, home, (tx, c) => inviteMember(tx, c, m, { email: " Partner@Members.test ", role: "co_owner" }, APP));
    expect(out.url).toContain(`${APP}/invite?t=`);
    expect(m.outbox[0]!.to).toBe("partner@members.test");
    expect(m.outbox[0]!.subject).toContain("Pat invited you to Home");
    expect(m.outbox[0]!.html).toContain("Patent pending");
    const t = tokenOf(m);
    const [stored] = await db.owner`SELECT count(*)::int AS n FROM invitations WHERE token_hash LIKE ${`%${t}%`}`;
    expect(stored!.n).toBe(0);
    expect(await peekInvite(db.app, t)).toMatchObject({ tenantName: "Home", email: "partner@members.test", role: "co_owner", invitedByName: "Pat" });
    expect(await acceptInvite(db.app, stranger, t)).toEqual({ error: "email" });
    expect(await acceptInvite(db.app, partner, t)).toEqual({ tenantId: home });
    expect(await acceptInvite(db.app, partner, t)).toEqual({ error: "gone" });
    expect(await peekInvite(db.app, t)).toBeNull();
    const members = await as(owner, home, (tx) => listMembers(tx));
    expect(members.map((x) => [x.email, x.role])).toEqual([
      ["owner@members.test", "owner"],
      ["partner@members.test", "co_owner"],
    ]);
    const [a] = await db.owner`SELECT count(*)::int AS n FROM audit_log WHERE tenant_id = ${home} AND action = 'member.joined'`;
    expect(a!.n).toBe(1);
  });

  it("refuses someone already in, and only the owner names a co-owner", async () => {
    await expect(as(owner, home, (tx, c) => inviteMember(tx, c, new NoMailer(true), { email: "partner@members.test", role: "viewer" }, APP))).rejects.toThrow(/already/);
    await expect(as(partner, home, (tx, c) => inviteMember(tx, c, new NoMailer(true), { email: "x@members.test", role: "co_owner" }, APP))).rejects.toThrow(/Only the owner/);
  });

  it("a newer invite ends the older one, and a withdrawn invite cannot be taken", async () => {
    const m = new NoMailer(true);
    await as(partner, home, (tx, c) => inviteMember(tx, c, m, { email: "teen@members.test", role: "contributor" }, APP));
    const first = tokenOf(m);
    await as(partner, home, (tx, c) => inviteMember(tx, c, m, { email: "teen@members.test", role: "viewer" }, APP));
    const second = tokenOf(m);
    expect(await acceptInvite(db.app, teen, first)).toEqual({ error: "gone" });
    const open = await as(owner, home, (tx, c) => listInvites(tx, c));
    expect(open.map((i) => i.role)).toEqual(["viewer"]);
    await as(owner, home, (tx, c) => revokeInvite(tx, c, open[0]!.id));
    expect(await acceptInvite(db.app, teen, second)).toEqual({ error: "gone" });
    // Email off: the link still comes back for the owner to send.
    const quiet = await as(owner, home, (tx, c) => inviteMember(tx, c, new NoMailer(false), { email: "teen@members.test", role: "viewer" }, APP));
    expect(quiet.emailed).toBe(false);
    expect(await acceptInvite(db.app, teen, quiet.url.split("t=")[1]!)).toEqual({ tenantId: home });
  });

  it("a viewer sees members but not invites, and cannot invite", async () => {
    expect((await as(teen, home, (tx) => listMembers(tx))).length).toBe(3);
    expect(await as(teen, home, (tx, c) => listInvites(tx, c))).toEqual([]);
    await expect(as(teen, home, (tx, c) => inviteMember(tx, c, new NoMailer(true), { email: "y@members.test", role: "viewer" }, APP))).rejects.toThrow(/owner or co-owner/);
  });

  it("an expired invite is gone", async () => {
    const m = new NoMailer(true);
    await as(owner, home, (tx, c) => inviteMember(tx, c, m, { email: "late@members.test", role: "viewer" }, APP, new Date(Date.now() - 8 * 86_400_000)));
    expect(await peekInvite(db.app, tokenOf(m))).toBeNull();
  });
});

describe("roles and leaving", () => {
  it("co-owners manage others but not co-owners or the owner", async () => {
    await as(partner, home, (tx, c) => changeMemberRole(tx, c, teen, "contributor"));
    await expect(as(partner, home, (tx, c) => changeMemberRole(tx, c, owner, "viewer"))).rejects.toThrow(/owner's role/);
    await expect(as(partner, home, (tx, c) => changeMemberRole(tx, c, teen, "co_owner"))).rejects.toThrow(/Only the owner/);
    await expect(as(partner, home, (tx, c) => removeMember(tx, c, owner))).rejects.toThrow(/owner cannot be removed/);
    await expect(as(teen, home, (tx, c) => removeMember(tx, c, partner))).rejects.toThrow(/owner or co-owner/);
  });

  it("a removed member loses the budget; a member can leave; the owner cannot", async () => {
    await as(owner, home, (tx, c) => removeMember(tx, c, teen));
    await expect(as(teen, home, async () => null)).rejects.toThrow(/not found/);
    await as(partner, home, (tx, c) => leaveTenant(tx, c));
    await expect(as(partner, home, async () => null)).rejects.toThrow(/not found/);
    await expect(as(owner, home, (tx, c) => leaveTenant(tx, c))).rejects.toThrow(/owner cannot leave/);
    const actions = await db.owner`SELECT action FROM audit_log WHERE tenant_id = ${home} AND action LIKE 'member.%' ORDER BY id`;
    expect(actions.map((r) => r.action)).toContain("member.removed");
    expect(actions.map((r) => r.action)).toContain("member.left");
  });

  it("a removed member can be invited back", async () => {
    const m = new NoMailer(true);
    await as(owner, home, (tx, c) => inviteMember(tx, c, m, { email: "teen@members.test", role: "viewer" }, APP));
    expect(await acceptInvite(db.app, teen, tokenOf(m))).toEqual({ tenantId: home });
    expect((await as(teen, home, async (_tx, c) => c.role))).toBe("viewer");
  });
});
