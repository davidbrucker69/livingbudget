import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testDatabase, type TestDb } from "@livingbudget/db/testing";
import { NoMailer } from "@livingbudget/connectors";
import {
  base32Decode,
  base32Encode,
  changePassword,
  confirmTwoStep,
  disableTwoStep,
  finishEmailLink,
  finishTwoStepSignIn,
  regenerateRecoveryCodes,
  requestEmailChange,
  resolveSession,
  sendEmailConfirmation,
  signIn,
  signInStep,
  signOutOtherSessions,
  signUp,
  startTwoStep,
  totpAt,
  totpMatch,
  twoStepStatus,
} from "../src/index.js";

// Security basics: email links work once for 24 hours, a change moves the login and tells the
// old email, password changes end other sessions, and two-step sign in holds the session
// until a fresh code or a one-time recovery code. Made up data.

const SEAL = "ef".repeat(32);
const APP = "https://app.example.test";
let db: TestDb;
let pat: string, sam: string;
const linkOf = (m: NoMailer) => /verify\?t=([A-Za-z0-9_-]+)/.exec(m.outbox.at(-1)!.text)![1]!;

beforeAll(async () => {
  db = await testDatabase();
  pat = (await signUp(db.app, { email: "pat@security.test", name: "Pat", password: "a long test password" }))!;
  sam = (await signUp(db.app, { email: "sam@security.test", name: null, password: "a long test password" }))!;
}, 60_000);

afterAll(async () => {
  await db?.close();
});

describe("codes", () => {
  it("matches the RFC 6238 test vector and base32 round trips", () => {
    const secret = Buffer.from("12345678901234567890");
    expect(totpAt(secret, Math.floor(59 / 30))).toBe("287082");
    expect(totpAt(secret, Math.floor(1111111109 / 30))).toBe("081804");
    expect(base32Decode(base32Encode(secret)).equals(secret)).toBe(true);
    const at = new Date(1111111109 * 1000);
    expect(totpMatch(secret, "081804", at)).toBe(37037036);
    expect(totpMatch(secret, "081804", new Date(at.getTime() + 30_000))).toBe(37037036);
    expect(totpMatch(secret, "081804", new Date(at.getTime() + 90_000))).toBeNull();
  });
});

describe("email", () => {
  it("confirms the login's email once", async () => {
    const m = new NoMailer(true);
    await sendEmailConfirmation(db.app, m, pat, APP);
    expect(m.outbox[0]!.to).toBe("pat@security.test");
    expect(m.outbox[0]!.html).toContain("Patent pending");
    const t = linkOf(m);
    expect(await finishEmailLink(db.app, m, t)).toEqual({ kind: "confirm", email: "pat@security.test" });
    expect(await finishEmailLink(db.app, m, t)).toBeNull();
    expect(await sendEmailConfirmation(db.app, m, pat, APP)).toBe("confirmed");
  });

  it("moves the login to a new email only through the link, and tells the old email", async () => {
    const m = new NoMailer(true);
    await expect(requestEmailChange(db.app, m, pat, { password: "wrong password!!", email: "new@security.test" }, APP)).rejects.toThrow(/password/);
    await expect(requestEmailChange(db.app, m, pat, { password: "a long test password", email: "sam@security.test" }, APP)).rejects.toThrow(/Another account/);
    await expect(requestEmailChange(db.app, m, pat, { password: "a long test password", email: "PAT@security.test" }, APP)).rejects.toThrow(/already your email/);
    await requestEmailChange(db.app, m, pat, { password: "a long test password", email: "New@Security.test" }, APP);
    expect(m.outbox.at(-1)!.to).toBe("new@security.test");
    expect(await signIn(db.app, "pat@security.test", "a long test password")).not.toBeNull();
    const t = linkOf(m);
    expect(await finishEmailLink(db.app, m, t)).toEqual({ kind: "change", email: "new@security.test" });
    expect(m.outbox.at(-1)!.to).toBe("pat@security.test");
    expect(m.outbox.at(-1)!.text).toContain("new@security.test");
    expect(await signIn(db.app, "pat@security.test", "a long test password")).toBeNull();
    expect(await signIn(db.app, "new@security.test", "a long test password")).not.toBeNull();
    const [u] = await db.owner`SELECT email_confirmed_at FROM users WHERE id = ${pat}`;
    expect(u!.email_confirmed_at).not.toBeNull();
  });

  it("a confirm link for an email the login has left confirms nothing", async () => {
    const m = new NoMailer(true);
    await sendEmailConfirmation(db.app, m, sam, APP);
    const confirm = linkOf(m);
    await requestEmailChange(db.app, m, sam, { password: "a long test password", email: "sam2@security.test" }, APP);
    await finishEmailLink(db.app, m, linkOf(m));
    await db.owner`UPDATE users SET email_confirmed_at = NULL WHERE id = ${sam}`;
    expect(await finishEmailLink(db.app, m, confirm)).toBeNull();
  });
});

describe("password and sessions", () => {
  it("changing the password keeps this session and ends the others", async () => {
    const a = (await signIn(db.app, "new@security.test", "a long test password"))!;
    const b = (await signIn(db.app, "new@security.test", "a long test password"))!;
    await expect(changePassword(db.app, pat, a.token, { current: "nope nope nope", next: "a brand new password" })).rejects.toThrow(/password/);
    await changePassword(db.app, pat, a.token, { current: "a long test password", next: "a brand new password" });
    expect(await resolveSession(db.app, a.token)).not.toBeNull();
    expect(await resolveSession(db.app, b.token)).toBeNull();
    expect(await signIn(db.app, "new@security.test", "a brand new password")).not.toBeNull();
  });

  it("signs out other sessions", async () => {
    const a = (await signIn(db.app, "new@security.test", "a brand new password"))!;
    expect(await signOutOtherSessions(db.app, pat, a.token)).toBeGreaterThan(0);
    expect(await resolveSession(db.app, a.token)).not.toBeNull();
  });
});

describe("two-step sign in", () => {
  let secret: Buffer;
  let codes: string[] = [];
  const t0 = new Date("2026-12-20T12:00:00Z");

  it("turns on only with a right code, and stores the secret sealed", async () => {
    const s = await startTwoStep(db.app, pat, SEAL);
    expect(s.uri).toContain("otpauth://totp/Living%20Budget%3Anew%40security.test");
    secret = base32Decode(s.secret);
    await expect(confirmTwoStep(db.app, pat, "000000", SEAL, t0)).rejects.toThrow(/did not match/);
    codes = await confirmTwoStep(db.app, pat, totpAt(secret, Math.floor(t0.getTime() / 30000)), SEAL, t0);
    expect(codes).toHaveLength(10);
    const [row] = await db.owner`SELECT sealed_secret FROM user_mfa WHERE user_id = ${pat}`;
    expect(row!.sealed_secret).not.toContain(s.secret);
    expect(await twoStepStatus(db.app, pat)).toEqual({ on: true, recoveryLeft: 10 });
  });

  it("holds the session until a fresh code", async () => {
    expect(await signIn(db.app, "new@security.test", "a brand new password")).toBeNull();
    const step = (await signInStep(db.app, "new@security.test", "a brand new password"))!;
    expect("challenge" in step).toBe(true);
    const challenge = (step as { challenge: string }).challenge;
    // The code that turned it on was already used.
    expect(await finishTwoStepSignIn(db.app, challenge, totpAt(secret, Math.floor(t0.getTime() / 30000)), SEAL, t0)).toBeNull();
    const later = new Date(t0.getTime() + 60_000);
    const ok = await finishTwoStepSignIn(db.app, challenge, totpAt(secret, Math.floor(later.getTime() / 30000)), SEAL, later);
    expect(ok?.userId).toBe(pat);
    expect(await resolveSession(db.app, ok!.token)).not.toBeNull();
    // A challenge works once.
    await expect(finishTwoStepSignIn(db.app, challenge, "123456", SEAL, later)).rejects.toThrow(/ended/);
  });

  it("ends a challenge after 5 wrong tries", async () => {
    const step = (await signInStep(db.app, "new@security.test", "a brand new password")) as { challenge: string };
    for (let i = 0; i < 5; i++) expect(await finishTwoStepSignIn(db.app, step.challenge, "000000", SEAL)).toBeNull();
    await expect(finishTwoStepSignIn(db.app, step.challenge, "000000", SEAL)).rejects.toThrow(/ended/);
  });

  it("takes each recovery code once, and new codes replace the old", async () => {
    const one = (await signInStep(db.app, "new@security.test", "a brand new password")) as { challenge: string };
    expect(await finishTwoStepSignIn(db.app, one.challenge, codes[0]!.toUpperCase(), SEAL)).not.toBeNull();
    const two = (await signInStep(db.app, "new@security.test", "a brand new password")) as { challenge: string };
    expect(await finishTwoStepSignIn(db.app, two.challenge, codes[0]!, SEAL)).toBeNull();
    expect((await twoStepStatus(db.app, pat)).recoveryLeft).toBe(9);
    const fresh = await regenerateRecoveryCodes(db.app, pat, "a brand new password");
    expect(await finishTwoStepSignIn(db.app, two.challenge, codes[1]!, SEAL)).toBeNull();
    expect(await finishTwoStepSignIn(db.app, two.challenge, fresh[0]!, SEAL)).not.toBeNull();
  });

  it("turns off with the password", async () => {
    await expect(disableTwoStep(db.app, pat, "wrong password!!")).rejects.toThrow(/password/);
    await disableTwoStep(db.app, pat, "a brand new password");
    expect(await signIn(db.app, "new@security.test", "a brand new password")).not.toBeNull();
  });
});
