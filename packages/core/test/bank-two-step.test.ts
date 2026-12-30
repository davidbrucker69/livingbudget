import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testDatabase, type TestDb } from "@livingbudget/db/testing";
import { withTenant } from "@livingbudget/db";
import {
  assistantBankBlocked,
  bankMfaState,
  base32Decode,
  confirmTwoStep,
  createTenant,
  disableTwoStep,
  finishTwoStepSignIn,
  signInStep,
  signUp,
  startSession,
  startTwoStep,
  tenantNeedsBankMfa,
  totpAt,
  callerIn,
} from "../src/index.js";

// Linked banks need two-step sign in: a password-only session cannot open Plaid Link or see
// linked bank data until the login turns two-step sign in on and signs in with it.

const SEAL = "ef".repeat(32);
let db: TestDb;
let pat: string;
let secret: Buffer;
const PW = "a long test password";

beforeAll(async () => {
  db = await testDatabase();
  pat = (await signUp(db.app, { email: "pat@bankmfa.test", name: "Pat", password: PW }))!;
}, 60_000);

afterAll(async () => {
  await db?.close();
});

describe("two-step sign in for linked banks", () => {
  it("asks a password-only login to enroll, then accepts the session that turned it on", async () => {
    const first = await startSession(db.app, pat);
    expect(await bankMfaState(db.app, pat, first)).toBe("enroll");

    const other = await startSession(db.app, pat);
    const s = await startTwoStep(db.app, pat, SEAL);
    secret = base32Decode(s.secret);
    const t0 = new Date();
    await confirmTwoStep(db.app, pat, totpAt(secret, Math.floor(t0.getTime() / 30000)), SEAL, t0, first);
    expect(await bankMfaState(db.app, pat, first)).toBe("ok");
    // Other sessions opened with only the password are ended.
    expect(await bankMfaState(db.app, pat, other)).toBe("signin");
  });

  it("marks a session that passed the code step", async () => {
    const step = (await signInStep(db.app, "pat@bankmfa.test", PW)) as { challenge: string };
    expect(step.challenge).toBeTruthy();
    const later = new Date(Date.now() + 60_000);
    const done = await finishTwoStepSignIn(db.app, step.challenge, totpAt(secret, Math.floor(later.getTime() / 30000)), SEAL, later);
    expect(done).toBeTruthy();
    expect(await bankMfaState(db.app, pat, done!.token)).toBe("ok");
    // A session opened with only the password, while two-step is on, cannot exist through sign in;
    // one made directly is still not marked as passed.
    const plain = await startSession(db.app, pat);
    expect(await bankMfaState(db.app, pat, plain)).toBe("signin");
  });

  it("goes back to enroll when two-step sign in is turned off", async () => {
    const token = await startSession(db.app, pat);
    await db.owner`UPDATE sessions SET mfa_passed = true WHERE user_id = ${pat}`;
    expect(await bankMfaState(db.app, pat, token)).toBe("ok");
    await disableTwoStep(db.app, pat, PW);
    expect(await bankMfaState(db.app, pat, token)).toBe("enroll");
  });

  it("leaves a paid budget without linked banks usable, and protects it once a bank is linked", async () => {
    const tenantId = await createTenant(db.app, pat, { mode: "personal", name: "Home", acceptTerms: true });
    await db.owner`UPDATE entitlements SET plan = 'personal_paid', status = 'active' WHERE tenant_id = ${tenantId}`;
    const check = () => withTenant(db.app, { tenantId, userId: pat }, async (tx) => ({
      needs: await tenantNeedsBankMfa(tx),
      blocked: await assistantBankBlocked(tx, { ...(await callerIn(tx, pat, tenantId)), userId: pat }),
    }));
    expect(await check()).toEqual({ needs: false, blocked: false });
    await db.owner`INSERT INTO connections (tenant_id, provider, item_id, status) VALUES (${tenantId}, 'plaid', 'item-test', 'active')`;
    expect(await check()).toEqual({ needs: true, blocked: true });
  });
});
