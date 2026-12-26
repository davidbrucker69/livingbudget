import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { asUser, type Sql } from "@livingbudget/db";
import { badInput, LbError } from "./errors.js";

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number, opts: { N: number; r: number; p: number }) => Promise<Buffer>;
const PARAMS = { N: 16384, r: 8, p: 1 };
const KEY_LEN = 32;
const SESSION_DAYS = 14;

/** Password hash as `scrypt$N$r$p$salt$key` (base64). */
export async function hashPassword(password: string): Promise<string> {
  if (password.length < 10 || password.length > 200) throw badInput("Use a password of 10 to 200 characters.");
  const salt = randomBytes(16);
  const key = await scrypt(password, salt, KEY_LEN, PARAMS);
  return ["scrypt", PARAMS.N, PARAMS.r, PARAMS.p, salt.toString("base64"), key.toString("base64")].join("$");
}

export async function verifyPassword(password: string, stored: string | null): Promise<boolean> {
  if (!stored) return false;
  const parts = stored.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;
  const [, n, r, p, salt, key] = parts as [string, string, string, string, string, string];
  const want = Buffer.from(key, "base64");
  const got = await scrypt(password, Buffer.from(salt, "base64"), want.length, { N: Number(n), r: Number(r), p: Number(p) });
  return got.length === want.length && timingSafeEqual(got, want);
}

export const tokenHash = (token: string) => createHash("sha256").update(token).digest("hex");

/** Sign up. Returns the new login id, or null when the email is taken; the caller answers the same either way. */
export async function signUp(sql: Sql, input: { email: string; name: string | null; password: string; postalCode?: string | null; requirePostalCode?: boolean }): Promise<string | null> {
  if (input.requirePostalCode) requirePostalCode(input.postalCode);
  else postalCodeOf(input.postalCode);
  const hash = await hashPassword(input.password);
  const [row] = await sql`SELECT lb_sign_up(${input.email.trim()}, ${input.name}, ${hash}) AS id`;
  return (row?.id as string | null) ?? null;
}

// A fixed hash so a sign in for an unknown email takes as long as one for a known email.
let decoy: string | null = null;

/**
 * The login for an email and password, or null. Takes the same time for an unknown email.
 * Throws LOCKED after too many tries for the email or from the address (migration 0027).
 */
async function checkCredentials(sql: Sql, email: string, password: string, ip: string | null): Promise<string | null> {
  const [t] = await sql`SELECT lb_sign_in_try(${email.trim()}, ${ip}) AS ok`;
  if (!t?.ok) throw new LbError("LOCKED", "Too many sign in tries. Wait 15 minutes, or reset your password to get in now.");
  const [row] = await sql`SELECT user_id, password_hash FROM lb_sign_in_lookup(${email.trim()})`;
  if (!row) {
    decoy ??= await hashPassword("decoy-password-not-used");
    await verifyPassword(password, decoy);
    return null;
  }
  if (!(await verifyPassword(password, row.password_hash as string | null))) return null;
  await sql`SELECT lb_sign_in_clear(${email.trim()})`;
  return row.user_id as string;
}

/** A new session for a login that has passed every sign in step. Only its hash is stored. */
export async function startSession(sql: Sql, userId: string, now = new Date()): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  const expires = new Date(now.getTime() + SESSION_DAYS * 86_400_000);
  await sql`SELECT lb_session_start(${tokenHash(token)}, ${userId}, ${expires})`;
  return token;
}

export const sessionExpiry = (now = new Date()) => new Date(now.getTime() + SESSION_DAYS * 86_400_000);

const MFA_MINUTES = 10;

/**
 * Sign in, step one. A right password gives a session, or, for a login with two-step sign in
 * on, a short challenge that waits for the authenticator code (finishTwoStepSignIn).
 */
export async function signInStep(
  sql: Sql,
  email: string,
  password: string,
  now = new Date(),
  ip: string | null = null,
): Promise<{ userId: string; token: string } | { userId: string; challenge: string } | null> {
  const userId = await checkCredentials(sql, email, password, ip);
  if (!userId) return null;
  const [m] = await sql`SELECT lb_mfa_required(${userId}) AS on`;
  if (m?.on) {
    const challenge = randomBytes(32).toString("base64url");
    await sql`SELECT lb_mfa_challenge_start(${tokenHash(challenge)}, ${userId}, ${new Date(now.getTime() + MFA_MINUTES * 60_000)})`;
    return { userId, challenge };
  }
  return { userId, token: await startSession(sql, userId, now) };
}

/**
 * Sign in with a password only. Returns a session token, or null for a wrong email or
 * password, and also null for a login with two-step sign in on (use signInStep for those).
 */
export async function signIn(sql: Sql, email: string, password: string, now = new Date(), ip: string | null = null): Promise<{ token: string; userId: string } | null> {
  const r = await signInStep(sql, email, password, now, ip);
  return r && "token" in r ? r : null;
}

export async function resolveSession(sql: Sql, token: string): Promise<{ userId: string; tenantId: string | null } | null> {
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) return null;
  const [row] = await sql`SELECT user_id, tenant_id FROM lb_session_find(${tokenHash(token)})`;
  return row ? { userId: row.user_id as string, tenantId: (row.tenant_id as string | null) ?? null } : null;
}

export async function signOut(sql: Sql, userId: string, token: string): Promise<void> {
  await asUser(sql, userId, (tx) => tx`UPDATE sessions SET ended_at = now() WHERE token_hash = ${tokenHash(token)} AND ended_at IS NULL`);
}

/** The terms version an owner agrees to at sign up. Change it the day changed terms go live. */
export const TERMS_VERSION = "2026-12-19";

/**
 * A new tenant with its first owner, a Free plan, the terms agreement and the data sharing
 * row. Free is free forever and its usage data is collected (Dave, 12/17/2026); anonymous
 * aggregates start on, and the owner can turn them off.
 */
export async function createTenant(
  sql: Sql,
  userId: string,
  input: { mode: "personal" | "business"; name: string; timezone?: string; acceptTerms: boolean; postalCode?: string | null },
): Promise<string> {
  if (!input.acceptTerms) throw badInput("Agree to the Terms of Service and Privacy Policy to continue.");
  const postalCode = postalCodeOf(input.postalCode);
  return asUser(sql, userId, async (tx) => {
    const [r] = await tx`SELECT lb_tenant_create(${userId}, ${input.mode}, ${input.name.trim()}, ${input.timezone ?? null}) AS id`;
    const tenantId = r!.id as string;
    await tx`SELECT set_config('app.tenant_id', ${tenantId}, true)`;
    if (postalCode) await tx`UPDATE tenants SET postal_code = ${postalCode} WHERE id = ${tenantId}`;
    await tx`INSERT INTO terms_acceptances (tenant_id, user_id, terms_version) VALUES (${tenantId}, ${userId}, ${TERMS_VERSION})`;
    await tx`INSERT INTO data_sharing (tenant_id, changed_by) VALUES (${tenantId}, ${userId})`;
    await tx`INSERT INTO usage_events (tenant_id, user_id, event, props) VALUES (${tenantId}, ${userId}, 'tenant.created', ${tx.json({ mode: input.mode })})`;
    return tenantId;
  });
}

/** Optional ZIP or postal code: trimmed, blank becomes null, longer than 16 characters is refused. */
export function postalCodeOf(raw: string | null | undefined): string | null {
  const value = (raw ?? "").trim();
  if (!value) return null;
  if (value.length > 16) throw badInput("Use a ZIP or postal code of 16 characters or fewer.");
  return value;
}

/** New web signups must give a ZIP or postal code. */
export function requirePostalCode(raw: string | null | undefined): string {
  const value = postalCodeOf(raw);
  if (!value) throw badInput("Enter your ZIP or postal code.");
  return value;
}
