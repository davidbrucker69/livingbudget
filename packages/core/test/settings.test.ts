import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withTenant, type Tx } from "@livingbudget/db";
import { testDatabase, type TestDb } from "@livingbudget/db/testing";
import { callerIn, createTenant, dataSharing, recordSignupInterest, renameTenant, requirePostalCode, setDataSharing, setPostalCode, signUp, tenantPostalCode } from "../src/index.js";

// The anonymous totals switch (owners and co-owners only, audited) and the "tell me when it
// is ready" interests from the landing page. Made up data.

let db: TestDb;
let owner: string, viewer: string, home: string;

beforeAll(async () => {
  db = await testDatabase();
  owner = (await signUp(db.app, { email: "settings@example.test", name: "Pat", password: "a long test password" }))!;
  viewer = (await signUp(db.app, { email: "settings-viewer@example.test", name: null, password: "a long test password" }))!;
  home = await createTenant(db.app, owner, { mode: "personal", name: "Home", acceptTerms: true, postalCode: " 66062 " });
  await db.owner`INSERT INTO user_tenant_memberships (user_id, tenant_id, role) VALUES (${viewer}, ${home}, 'viewer')`;
}, 60_000);

afterAll(async () => {
  await db?.close();
});

const as = <T>(userId: string, fn: (tx: Tx) => Promise<T>) => withTenant(db.app, { userId, tenantId: home }, fn);

describe("anonymous totals switch", () => {
  it("starts on, and an owner turns it off and on with an audit row each time", async () => {
    expect((await as(owner, (tx) => dataSharing(tx))).anonymousAggregates).toBe(true);
    await as(owner, async (tx) => setDataSharing(tx, await callerIn(tx, owner, home), false));
    expect((await as(owner, (tx) => dataSharing(tx))).anonymousAggregates).toBe(false);
    await as(owner, async (tx) => setDataSharing(tx, await callerIn(tx, owner, home), false));
    await as(owner, async (tx) => setDataSharing(tx, await callerIn(tx, owner, home), true));
    const rows = await db.owner`SELECT after FROM audit_log WHERE tenant_id = ${home} AND action = 'settings.data_sharing' ORDER BY id`;
    expect(rows.map((r) => (r.after as { anonymousAggregates: boolean }).anonymousAggregates)).toEqual([false, true]);
  });

  it("a viewer cannot change it", async () => {
    await expect(as(viewer, async (tx) => setDataSharing(tx, await callerIn(tx, viewer, home), false))).rejects.toThrow(/owner/);
    expect((await as(owner, (tx) => dataSharing(tx))).anonymousAggregates).toBe(true);
  });
});

describe("optional postal code", () => {
  it("stores a trimmed ZIP from tenant create, and blank stays null", async () => {
    expect(await as(owner, (tx) => tenantPostalCode(tx))).toBe("66062");
    const blank = await createTenant(db.app, owner, { mode: "business", name: "Shop", acceptTerms: true, postalCode: "   " });
    const stored = await withTenant(db.app, { userId: owner, tenantId: blank }, (tx) => tenantPostalCode(tx));
    expect(stored).toBeNull();
  });

  it("requires a non-empty ZIP for a new web signup", async () => {
    expect(() => requirePostalCode("")).toThrow(/ZIP or postal code/);
    expect(() => requirePostalCode("   ")).toThrow(/ZIP or postal code/);
    expect(requirePostalCode(" 66062 ")).toBe("66062");
    await expect(signUp(db.app, { email: "needs-zip@example.test", name: null, password: "a long test password", postalCode: "", requirePostalCode: true })).rejects.toThrow(/ZIP or postal code/);
    const id = await signUp(db.app, { email: "has-zip@example.test", name: null, password: "a long test password", postalCode: "66062", requirePostalCode: true });
    expect(id).toBeTruthy();
  });

  it("lets an owner update it with an audit row, and refuses a viewer or a long value", async () => {
    await as(owner, async (tx) => setPostalCode(tx, await callerIn(tx, owner, home), "66204"));
    expect(await as(owner, (tx) => tenantPostalCode(tx))).toBe("66204");
    const rows = await db.owner`SELECT after FROM audit_log WHERE tenant_id = ${home} AND action = 'settings.postal_code' ORDER BY id`;
    expect(rows.map((r) => (r.after as { postalCode: string | null }).postalCode)).toEqual(["66204"]);
    await expect(as(viewer, async (tx) => setPostalCode(tx, await callerIn(tx, viewer, home), "00000"))).rejects.toThrow(/owner/);
    await expect(as(owner, async (tx) => setPostalCode(tx, await callerIn(tx, owner, home), "12345678901234567"))).rejects.toThrow(/16/);
    expect(await as(owner, (tx) => tenantPostalCode(tx))).toBe("66204");
  });
});

describe("household name", () => {
  it("lets an owner rename it with an audit row, and refuses a viewer, a blank or a long name", async () => {
    const nameNow = async () => (await db.owner`SELECT name FROM tenants WHERE id = ${home}`)[0]!.name;
    await as(owner, async (tx) => renameTenant(tx, await callerIn(tx, owner, home), "  The Lakes  "));
    await as(owner, async (tx) => renameTenant(tx, await callerIn(tx, owner, home), "The Lakes"));
    expect(await nameNow()).toBe("The Lakes");
    const rows = await db.owner`SELECT before, after FROM audit_log WHERE tenant_id = ${home} AND action = 'settings.name'`;
    expect(rows.map((r) => [r.before, r.after])).toEqual([[{ name: "Home" }, { name: "The Lakes" }]]);
    await expect(as(viewer, async (tx) => renameTenant(tx, await callerIn(tx, viewer, home), "Mine"))).rejects.toThrow(/owner/);
    await expect(as(owner, async (tx) => renameTenant(tx, await callerIn(tx, owner, home), "  "))).rejects.toThrow(/Enter a name/);
    await expect(as(owner, async (tx) => renameTenant(tx, await callerIn(tx, owner, home), "x".repeat(121)))).rejects.toThrow(/120/);
    expect(await nameNow()).toBe("The Lakes");
  });
});

describe("signup interests", () => {
  it("keeps plugin and licensing once each and ignores anything else", async () => {
    await recordSignupInterest(db.app, owner, "plugin");
    await recordSignupInterest(db.app, owner, "PLUGIN");
    await recordSignupInterest(db.app, owner, "licensing");
    await recordSignupInterest(db.app, owner, "<script>");
    await recordSignupInterest(db.app, owner, "");
    const rows = await db.owner`SELECT interest FROM signup_interests WHERE user_id = ${owner} ORDER BY interest`;
    expect(rows.map((r) => r.interest)).toEqual(["licensing", "plugin"]);
  });

  it("the app role cannot read the list directly", async () => {
    await expect(db.app`SELECT * FROM signup_interests`).rejects.toThrow();
  });
});
