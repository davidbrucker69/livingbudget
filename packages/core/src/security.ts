import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { asUser, type Sql, type Tx } from "@livingbudget/db";
import { seal, simpleMail, unseal, type Mailer } from "@livingbudget/connectors";
import { hashPassword, sessionExpiry, tokenHash, verifyPassword } from "./auth.js";
import { badInput, LbError } from "./errors.js";

// Security basics: confirm your email, change your email or password, sign out other
// devices, and two-step sign in with an authenticator app plus recovery codes.

const LINK_HOURS = 24;
const ISSUER = "Living Budget";
const MFA_PURPOSE = "totp_secret";
const STEP_SECONDS = 30;
const RECOVERY_CODES = 10;

const EMAIL_SHAPE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const base = (appUrl: string) => appUrl.replace(/\/$/, "");
const hi = (name: unknown) => (name ? `Hi ${String(name).slice(0, 60)},` : "Hi,");

async function me(tx: Tx, userId: string) {
  const [u] = await tx`SELECT email::text AS email, name, email_confirmed_at, password_hash FROM users WHERE id = ${userId}`;
  if (!u) throw badInput("Sign in again.");
  return { email: u.email as string, name: (u.name as string | null) ?? null, confirmedAt: (u.email_confirmed_at as Date | null) ?? null, passwordHash: (u.password_hash as string | null) ?? null };
}

async function requirePassword(tx: Tx, userId: string, password: string) {
  const u = await me(tx, userId);
  if (!(await verifyPassword(password, u.passwordHash))) throw badInput("That password is not right.");
  return u;
}

/** Email a link that confirms the login's own email. Quietly does nothing once confirmed. */
export async function sendEmailConfirmation(sql: Sql, mailer: Mailer, userId: string, appUrl: string, now = new Date()): Promise<"sent" | "not_sent" | "confirmed" | "limit"> {
  const token = randomBytes(32).toString("base64url");
  const r = await asUser(sql, userId, async (tx) => {
    const u = await me(tx, userId);
    if (u.confirmedAt) return { out: "confirmed" as const, u };
    const [s] = await tx`SELECT lb_email_token_start(${tokenHash(token)}, 'confirm', ${u.email}, ${new Date(now.getTime() + LINK_HOURS * 3_600_000)}) AS r`;
    return { out: s!.r === "ok" ? ("ok" as const) : ("limit" as const), u };
  });
  if (r.out !== "ok") return r.out;
  return mailer.send(
    simpleMail(
      r.u.email,
      "Confirm your email for Living Budget",
      [hi(r.u.name), "Confirm this is your email so we can reach you about your budget and help you get back in if you forget your password. The link works once, for 24 hours.", "If you did not make a Living Budget account, you can ignore this email."],
      { label: "Confirm my email", url: `${base(appUrl)}/verify?t=${token}` },
    ),
  );
}

/** Ask to move the login to a new email. The change happens when the link sent there is used. */
export async function requestEmailChange(sql: Sql, mailer: Mailer, userId: string, input: { password: string; email: string }, appUrl: string, now = new Date()): Promise<"sent" | "not_sent"> {
  const next = input.email.trim().toLowerCase();
  if (!EMAIL_SHAPE.test(next) || next.length > 254) throw badInput("Enter a valid email.");
  const token = randomBytes(32).toString("base64url");
  const u = await asUser(sql, userId, async (tx) => {
    const u = await requirePassword(tx, userId, input.password);
    const [s] = await tx`SELECT lb_email_token_start(${tokenHash(token)}, 'change', ${next}, ${new Date(now.getTime() + LINK_HOURS * 3_600_000)}) AS r`;
    if (s!.r === "same") throw badInput("That is already your email.");
    // The answer for a taken email is plain: only the person who knows this password sees it.
    if (s!.r === "taken") throw badInput("Another account already uses that email.");
    if (s!.r === "limit") throw badInput("Too many emails sent. Try again in an hour.");
    return u;
  });
  return mailer.send(
    simpleMail(
      next,
      "Confirm your new email for Living Budget",
      [hi(u.name), `Use the button below to move your Living Budget sign in from ${u.email} to this email. The link works once, for 24 hours.`, "If you did not ask for this, you can ignore this email and nothing changes."],
      { label: "Use this email", url: `${base(appUrl)}/verify?t=${token}` },
    ),
  );
}

/** Use an email link. For a change, the old email hears about it. Null for a bad or used link. */
export async function finishEmailLink(sql: Sql, mailer: Mailer, token: string): Promise<{ kind: "confirm" | "change"; email: string } | null> {
  if (!/^[A-Za-z0-9_-]{40,60}$/.test(token)) return null;
  const [r] = await sql`SELECT kind, email, old_email FROM lb_email_token_finish(${tokenHash(token)})`;
  if (!r) return null;
  if (r.kind === "change" && r.old_email) {
    try {
      await mailer.send(
        simpleMail(r.old_email as string, "Your Living Budget email was changed", [
          "Hi,",
          `Your Living Budget sign in now uses ${r.email as string} instead of this email.`,
          "If you did not do this, reply to this email right away.",
        ]),
      );
    } catch (e) {
      console.error("email change notice failed", { error: (e as Error).message });
    }
  }
  return { kind: r.kind as "confirm" | "change", email: r.email as string };
}

/** Change the login's own name. Blank removes it, as at sign up where it is optional. */
export async function changeName(sql: Sql, userId: string, raw: string): Promise<void> {
  const name = raw.trim();
  if (name.length > 120) throw badInput("Use a name of 120 characters or fewer.");
  await asUser(sql, userId, (tx) => tx`UPDATE users SET name = ${name || null} WHERE id = ${userId}`);
}

/** Change the password with the current one. Every other session ends; this one stays. */
export async function changePassword(sql: Sql, userId: string, currentToken: string, input: { current: string; next: string }): Promise<void> {
  const hash = await hashPassword(input.next);
  await asUser(sql, userId, async (tx) => {
    await requirePassword(tx, userId, input.current);
    await tx`UPDATE users SET password_hash = ${hash} WHERE id = ${userId}`;
    await tx`UPDATE sessions SET ended_at = now() WHERE user_id = ${userId} AND ended_at IS NULL AND token_hash <> ${tokenHash(currentToken)}`;
  });
}

/** End every session of this login except the one asking. Returns how many ended. */
export async function signOutOtherSessions(sql: Sql, userId: string, currentToken: string): Promise<number> {
  const rows = await asUser(sql, userId, (tx) => tx`UPDATE sessions SET ended_at = now()
    WHERE user_id = ${userId} AND ended_at IS NULL AND expires_at > now() AND token_hash <> ${tokenHash(currentToken)} RETURNING 1`);
  return rows.length;
}

/** Open sessions of this login, newest first. */
export async function openSessions(sql: Sql, userId: string): Promise<number> {
  const [r] = await asUser(sql, userId, (tx) => tx`SELECT count(*)::int AS n FROM sessions WHERE user_id = ${userId} AND ended_at IS NULL AND expires_at > now()`);
  return Number(r?.n ?? 0);
}

// ---------- Time-based one-time codes (RFC 6238, SHA-1, 6 digits, 30 seconds) ----------

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32Encode(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(s: string): Buffer {
  const clean = s.replace(/[\s=-]/g, "").toUpperCase();
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const i = B32.indexOf(ch);
    if (i < 0) throw new Error("bad base32");
    value = (value << 5) | i;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export function totpAt(secret: Buffer, step: number): string {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(step));
  const h = createHmac("sha1", secret).update(msg).digest();
  const off = h[h.length - 1]! & 15;
  const n = ((h[off]! & 127) << 24) | (h[off + 1]! << 16) | (h[off + 2]! << 8) | h[off + 3]!;
  return String(n % 1_000_000).padStart(6, "0");
}

/** The time step a code is good for (now, or one step either side for clock drift), or null. */
export function totpMatch(secret: Buffer, code: string, now = new Date()): number | null {
  const c = code.replace(/\s/g, "");
  if (!/^\d{6}$/.test(c)) return null;
  const step = Math.floor(now.getTime() / 1000 / STEP_SECONDS);
  for (const s of [step, step - 1, step + 1]) {
    const want = totpAt(secret, s);
    if (timingSafeEqual(Buffer.from(want), Buffer.from(c))) return s;
  }
  return null;
}

const recoveryHash = (code: string) => tokenHash(`recovery:${code.replace(/[\s-]/g, "").toLowerCase()}`);

export interface TwoStepStatus {
  on: boolean;
  recoveryLeft: number;
}

export async function twoStepStatus(sql: Sql, userId: string): Promise<TwoStepStatus> {
  const [r] = await asUser(sql, userId, (tx) => tx`SELECT enabled_at, cardinality(recovery_hashes) AS left FROM user_mfa WHERE user_id = ${userId}`);
  return { on: !!r?.enabled_at, recoveryLeft: r?.enabled_at ? Number(r.left) : 0 };
}

/** Begin turning on two-step sign in: a new secret for the authenticator app, not yet on. */
export async function startTwoStep(sql: Sql, userId: string, sealKey?: string): Promise<{ secret: string; uri: string }> {
  const secret = base32Encode(randomBytes(20));
  const email = await asUser(sql, userId, async (tx) => {
    const [cur] = await tx`SELECT enabled_at FROM user_mfa WHERE user_id = ${userId}`;
    if (cur?.enabled_at) throw badInput("Two-step sign in is already on.");
    const sealed = seal(secret, MFA_PURPOSE, sealKey);
    await tx`INSERT INTO user_mfa (user_id, sealed_secret) VALUES (${userId}, ${sealed})
      ON CONFLICT (user_id) DO UPDATE SET sealed_secret = EXCLUDED.sealed_secret, enabled_at = NULL, recovery_hashes = '{}', last_step = NULL`;
    return (await me(tx, userId)).email;
  });
  const label = encodeURIComponent(`${ISSUER}:${email}`);
  return { secret, uri: `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent(ISSUER)}&algorithm=SHA1&digits=6&period=${STEP_SECONDS}` };
}

/** The pending secret, to show again while the person sets up their app. */
export async function pendingTwoStep(sql: Sql, userId: string, sealKey?: string): Promise<{ secret: string; uri: string } | null> {
  return asUser(sql, userId, async (tx) => {
    const [r] = await tx`SELECT sealed_secret, enabled_at FROM user_mfa WHERE user_id = ${userId}`;
    if (!r || r.enabled_at) return null;
    const secret = unseal(r.sealed_secret as string, MFA_PURPOSE, sealKey);
    const email = (await me(tx, userId)).email;
    return { secret, uri: `otpauth://totp/${encodeURIComponent(`${ISSUER}:${email}`)}?secret=${secret}&issuer=${encodeURIComponent(ISSUER)}&algorithm=SHA1&digits=6&period=${STEP_SECONDS}` };
  });
}

function newRecoveryCodes(): string[] {
  return Array.from({ length: RECOVERY_CODES }, () => {
    const raw = base32Encode(randomBytes(6)).toLowerCase().slice(0, 10);
    return `${raw.slice(0, 5)}-${raw.slice(5)}`;
  });
}

/** Turn two-step sign in on with a code from the app. Returns the recovery codes, shown once. */
export async function confirmTwoStep(sql: Sql, userId: string, code: string, sealKey?: string, now = new Date(), currentToken?: string): Promise<string[]> {
  const codes = newRecoveryCodes();
  await asUser(sql, userId, async (tx) => {
    const [r] = await tx`SELECT sealed_secret, enabled_at FROM user_mfa WHERE user_id = ${userId}`;
    if (!r || r.enabled_at) throw badInput("Start setup again.");
    const step = totpMatch(base32Decode(unseal(r.sealed_secret as string, MFA_PURPOSE, sealKey)), code, now);
    if (step === null) throw badInput("That code did not match. Check the time on your phone and try the newest code.");
    await tx`UPDATE user_mfa SET enabled_at = now(), last_step = ${step}, recovery_hashes = ${codes.map(recoveryHash)} WHERE user_id = ${userId}`;
    // This session just proved the second factor; other sessions of this login end.
    if (currentToken) await tx`SELECT lb_session_mfa_on(${tokenHash(currentToken)})`;
  });
  return codes;
}

export type BankMfaState = "ok" | "enroll" | "signin";

/**
 * Whether this session may open Plaid Link or see linked bank data. Linked banks need
 * two-step sign in on, and a session that passed it (migration 0034).
 */
export async function bankMfaState(sql: Sql, userId: string, sessionToken: string): Promise<BankMfaState> {
  const [r] = await asUser(sql, userId, (tx) => tx`SELECT lb_bank_mfa_state(${tokenHash(sessionToken)}) AS s`);
  const v = r?.s as string | undefined;
  return v === "ok" || v === "enroll" ? v : "signin";
}

/**
 * Whether a budget holds linked bank data or the caller can link a bank, so two-step sign in
 * is needed before showing it. Runs inside the tenant.
 */
export async function tenantNeedsBankMfa(tx: Tx, c: { role: string; features: { has(f: "bank_link"): boolean } }): Promise<boolean> {
  const canLink = c.features.has("bank_link") && (c.role === "owner" || c.role === "co_owner" || c.role === "editor");
  if (canLink) return true;
  const [r] = await tx`SELECT EXISTS (SELECT 1 FROM connections WHERE provider = 'plaid')
    OR EXISTS (SELECT 1 FROM transactions WHERE source = 'plaid') AS needs`;
  return !!r?.needs;
}

/** Turn two-step sign in off, with the password. */
export async function disableTwoStep(sql: Sql, userId: string, password: string): Promise<void> {
  await asUser(sql, userId, async (tx) => {
    await requirePassword(tx, userId, password);
    await tx`DELETE FROM user_mfa WHERE user_id = ${userId}`;
  });
}

/** New recovery codes, with the password. The old ones stop working. */
export async function regenerateRecoveryCodes(sql: Sql, userId: string, password: string): Promise<string[]> {
  const codes = newRecoveryCodes();
  await asUser(sql, userId, async (tx) => {
    await requirePassword(tx, userId, password);
    const rows = await tx`UPDATE user_mfa SET recovery_hashes = ${codes.map(recoveryHash)} WHERE user_id = ${userId} AND enabled_at IS NOT NULL RETURNING 1`;
    if (!rows.length) throw badInput("Two-step sign in is off.");
  });
  return codes;
}

/**
 * Sign in, step two: the authenticator code (or a recovery code) for a challenge from
 * signInStep. Returns a session, or null for a wrong code; after 5 tries the challenge ends.
 */
export async function finishTwoStepSignIn(sql: Sql, challenge: string, code: string, sealKey?: string, now = new Date()): Promise<{ userId: string; token: string } | null> {
  if (!/^[A-Za-z0-9_-]{40,60}$/.test(challenge)) return null;
  const [r] = await sql`SELECT user_id, sealed_secret, recovery_hashes, last_step FROM lb_mfa_challenge_try(${tokenHash(challenge)})`;
  if (!r) throw new LbError("STALE", "That sign in has ended. Sign in again.");
  const clean = code.trim();
  let step: number | null = null;
  let recovery: string | null = null;
  if (/^\d[\d\s]{5,7}$/.test(clean)) {
    step = totpMatch(base32Decode(unseal(r.sealed_secret as string, MFA_PURPOSE, sealKey)), clean, now);
    if (step !== null && r.last_step !== null && BigInt(step) <= BigInt(r.last_step as bigint)) step = null;
    if (step === null) return null;
  } else {
    const h = recoveryHash(clean);
    if (!(r.recovery_hashes as string[]).includes(h)) return null;
    recovery = h;
  }
  const token = randomBytes(32).toString("base64url");
  const [done] = await sql`SELECT lb_mfa_challenge_finish(${tokenHash(challenge)}, ${step === null ? null : String(step)}, ${recovery}, ${tokenHash(token)}, ${sessionExpiry(now)}) AS user_id`;
  if (!done?.user_id) return null;
  return { userId: done.user_id as string, token };
}

/**
 * For connected assistants, which have no browser session: linked bank data is shared only
 * when the person has two-step sign in on. Call inside the tenant.
 */
export async function assistantBankBlocked(tx: Tx, c: { userId: string; role: string; features: { has(f: "bank_link"): boolean } }): Promise<boolean> {
  if (!(await tenantNeedsBankMfa(tx, c))) return false;
  const [r] = await tx`SELECT 1 AS x FROM user_mfa WHERE user_id = ${c.userId} AND enabled_at IS NOT NULL`;
  return !r;
}
