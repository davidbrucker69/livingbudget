import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testDatabase, type TestDb } from "@livingbudget/db/testing";
import { NoMailer } from "@livingbudget/connectors";
import { changeName, finishPasswordReset, requestPasswordReset, signIn, signUp } from "../src/index.js";

// Password guessing: 10 tries for one email, or 50 from one address, in 15 minutes. Then even
// the right password waits, until the time passes or the password is reset. Made up data.

const GOOD = "a long test password";
let db: TestDb;
const tryIt = (email: string, password: string, ip: string | null = null) => signIn(db.app, email, password, new Date(), ip);
const age = (minutes: number) => db.owner`UPDATE sign_in_attempts SET created_at = created_at - ${`${minutes} minutes`}::interval`;

beforeAll(async () => {
  db = await testDatabase();
  for (const n of ["ann", "bea", "cal", "dee", "eve"]) await signUp(db.app, { email: `${n}@limit.test`, name: n, password: GOOD });
}, 60_000);

afterAll(async () => {
  await db?.close();
});

describe("sign in limit", () => {
  it("stops the 11th try for an email, however it is typed, and lets it in after 15 minutes", async () => {
    for (let i = 0; i < 10; i++) expect(await tryIt(i % 2 ? "ann@limit.test" : " ANN@limit.test", "wrong password")).toBeNull();
    await expect(tryIt("ann@limit.test", GOOD)).rejects.toMatchObject({ code: "LOCKED" });
    expect(await tryIt("bea@limit.test", GOOD)).not.toBeNull();
    await age(16);
    expect(await tryIt("ann@limit.test", GOOD)).not.toBeNull();
  });

  it("a right password clears the count", async () => {
    for (let round = 0; round < 2; round++) {
      for (let i = 0; i < 9; i++) expect(await tryIt("bea@limit.test", "wrong password")).toBeNull();
      expect(await tryIt("bea@limit.test", GOOD)).not.toBeNull();
    }
  });

  it("answers the same for an email with no login", async () => {
    for (let i = 0; i < 10; i++) expect(await tryIt("nobody@limit.test", "wrong password")).toBeNull();
    await expect(tryIt("nobody@limit.test", "wrong password")).rejects.toMatchObject({ code: "LOCKED" });
  });

  it("many tries at once cannot slip past", async () => {
    const all = await Promise.allSettled(Array.from({ length: 20 }, () => tryIt("cal@limit.test", "wrong password")));
    expect(all.filter((r) => r.status === "fulfilled")).toHaveLength(10);
  });

  it("a password reset ends the wait", async () => {
    for (let i = 0; i < 10; i++) await tryIt("dee@limit.test", "wrong password");
    const m = new NoMailer(true);
    await requestPasswordReset(db.app, m, "dee@limit.test", "https://app.example.test");
    const t = /reset\?t=([A-Za-z0-9_-]+)/.exec(m.outbox.at(-1)!.text)![1]!;
    expect(await finishPasswordReset(db.app, t, "a brand new password")).toBe(true);
    expect(await tryIt("dee@limit.test", "a brand new password")).not.toBeNull();
  });

  it("stops one address after 50 tries across emails, and no other address", async () => {
    for (let i = 0; i < 50; i++) await db.app`SELECT lb_sign_in_try(${`guess${i}@limit.test`}, '203.0.113.7')`;
    await expect(tryIt("eve@limit.test", GOOD, "203.0.113.7")).rejects.toMatchObject({ code: "LOCKED" });
    expect(await tryIt("eve@limit.test", GOOD, "203.0.113.8")).not.toBeNull();
  });

  it("keeps no plain email or address, drops old tries, and the app cannot read the table", async () => {
    await age(60 * 25);
    await tryIt("eve@limit.test", "wrong password", "203.0.113.9");
    const rows = await db.owner`SELECT email_hash, ip_hash FROM sign_in_attempts`;
    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows)).not.toMatch(/eve|203\.0/);
    await expect(db.app`SELECT * FROM sign_in_attempts`).rejects.toThrow(/permission denied/);
  });
});

describe("your name", () => {
  it("changes, clears when blank, and refuses more than 120 characters", async () => {
    const [u] = await db.owner`SELECT id FROM users WHERE email = 'eve@limit.test'`;
    const now = async () => (await db.owner`SELECT name FROM users WHERE id = ${u!.id}`)[0]!.name;
    await changeName(db.app, u!.id as string, "  Eve Lake ");
    expect(await now()).toBe("Eve Lake");
    await expect(changeName(db.app, u!.id as string, "x".repeat(121))).rejects.toThrow(/120/);
    await changeName(db.app, u!.id as string, " ");
    expect(await now()).toBeNull();
  });
});
