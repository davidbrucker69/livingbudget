import { randomBytes, randomInt } from "node:crypto";
import { asUser, type Sql } from "@livingbudget/db";
import { simpleMail, type Mail, type Mailer } from "@livingbudget/connectors";
import { tokenHash } from "./auth.js";
import { requestPasswordReset } from "./email.js";
import { notFound } from "./errors.js";

// The owner admin back office. Who may enter is the ADMIN_EMAILS allowlist (checked on every
// request) plus a one-time code emailed to that address, which opens an admin session tied
// to the login's own session. Every read goes through a definer function that checks the
// admin session first (migration 0013), and returns no budget figures, transactions, Plaid
// tokens or card details. Every admin sign in, page view, lookup and action is audited.

const CODE_MINUTES = 10;
/** An admin session lasts 12 hours (12/26/2026; it was 8), or until the admin leaves. */
const ADMIN_HOURS = 12;

/** The allowlist from ADMIN_EMAILS (comma or space separated), lowercased. Empty means no one. */
export function adminEmails(env: Record<string, string | undefined> = process.env): Set<string> {
  return new Set(
    (env.ADMIN_EMAILS ?? "")
      .split(/[\s,;]+/)
      .map((e) => e.trim().toLowerCase())
      .filter((e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)),
  );
}

/** The login's own email, when it is on the allowlist; otherwise null. */
export async function adminEmailOf(sql: Sql, userId: string, env: Record<string, string | undefined> = process.env): Promise<string | null> {
  const list = adminEmails(env);
  if (list.size === 0) return null;
  const [u] = await asUser(sql, userId, (tx) => tx`SELECT email::text AS email FROM users WHERE id = ${userId}`);
  const email = (u?.email as string | undefined)?.toLowerCase();
  return email && list.has(email) ? email : null;
}

const codeHash = (userId: string, sessionHash: string, code: string) => tokenHash(`admin:${userId}:${sessionHash}:${code}`);

/**
 * Email a six digit code to an allowlisted login for its current session. "limited" after
 * five codes in an hour; "no_mail" when email is not set up (the code cannot be delivered).
 */
export async function startAdminCheck(sql: Sql, mailer: Mailer, userId: string, sessionToken: string, env: Record<string, string | undefined> = process.env, now = new Date()): Promise<"sent" | "limited" | "no_mail"> {
  const email = await adminEmailOf(sql, userId, env);
  if (!email) throw notFound();
  if (!mailer.live) return "no_mail";
  const sessionHash = tokenHash(sessionToken);
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const expires = new Date(now.getTime() + CODE_MINUTES * 60_000);
  const [r] = await sql`SELECT lb_admin_challenge_start(${userId}, ${sessionHash}, ${codeHash(userId, sessionHash, code)}, ${expires}) AS ok`;
  if (!r?.ok) return "limited";
  await mailer.send(adminCodeMail(email, code));
  return "sent";
}

export function adminCodeMail(to: string, code: string): Mail {
  return simpleMail(to, `Your Living Budget admin code: ${code}`, [
    `Your admin sign in code is ${code}. It works once, for ${CODE_MINUTES} minutes, in the browser where you asked for it.`,
    "If you did not ask for it, someone has your password: change it now.",
  ]);
}

/** Check a code. A right code returns a new admin token for the cookie; anything else null. */
export async function finishAdminCheck(sql: Sql, userId: string, sessionToken: string, code: string, env: Record<string, string | undefined> = process.env, now = new Date()): Promise<string | null> {
  if (!(await adminEmailOf(sql, userId, env))) throw notFound();
  const c = code.replace(/\s+/g, "");
  if (!/^\d{6}$/.test(c)) return null;
  const sessionHash = tokenHash(sessionToken);
  const token = randomBytes(32).toString("base64url");
  const expires = new Date(now.getTime() + ADMIN_HOURS * 3_600_000);
  const [r] = await sql`SELECT lb_admin_challenge_finish(${userId}, ${sessionHash}, ${codeHash(userId, sessionHash, c)}, ${tokenHash(token)}, ${expires}) AS ok`;
  return r?.ok ? token : null;
}

export const ADMIN_SESSION_SECONDS = ADMIN_HOURS * 3600;

/** What every admin read needs: the pool and the hash of a live admin token. */
export interface AdminCtx {
  sql: Sql;
  adminHash: string;
  userId: string;
  /** The admin's email, when known (admin sessions opened by the emailed code). */
  email?: string;
}

/** The admin context for a cookie pair, or null when the admin session or login session is not live. */
export async function resolveAdmin(sql: Sql, adminToken: string, sessionToken: string): Promise<AdminCtx | null> {
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(adminToken) || !/^[A-Za-z0-9_-]{20,100}$/.test(sessionToken)) return null;
  const adminHash = tokenHash(adminToken);
  const [r] = await sql`SELECT lb_admin_session_find(${adminHash}, ${tokenHash(sessionToken)}) AS user_id`;
  return r?.user_id ? { sql, adminHash, userId: r.user_id as string } : null;
}

export async function endAdmin(sql: Sql, adminToken: string): Promise<void> {
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(adminToken)) return;
  await sql`SELECT lb_admin_session_end(${tokenHash(adminToken)})`;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ACTION = /^[a-z][a-z0-9_.]{1,60}$/;

/** One admin audit row. Details are short words and numbers only. */
export async function adminLog(a: AdminCtx, action: string, target: { type: string; id: string | null } | null = null, detail: Record<string, string | number> | null = null): Promise<void> {
  if (!ACTION.test(action)) throw new Error("bad admin action");
  const kept: Record<string, string | number> = {};
  for (const [k, v] of Object.entries(detail ?? {})) {
    if (!/^[a-z_]{1,30}$/.test(k)) continue;
    if (typeof v === "number" && Number.isFinite(v)) kept[k] = v;
    else if (typeof v === "string") kept[k] = v.slice(0, 120);
  }
  await a.sql`SELECT lb_admin_log(${a.adminHash}, ${action}, ${target?.type ?? null}, ${target?.id?.slice(0, 254) ?? null},
    ${detail ? a.sql.json(kept) : null})`;
}

const num = (v: unknown) => Number(v ?? 0);
const date = (v: unknown) => (v ? new Date(v as string) : null);

export interface AdminOverview {
  users: number;
  users7d: number;
  users30d: number;
  personalWorkspaces: number;
  businessWorkspaces: number;
  paidPersonal: number;
  paidBusiness: number;
  paidMulti: number;
  pluginPro: number;
  pastDue: number;
  bankLinked: number;
}

export async function adminOverview(a: AdminCtx): Promise<AdminOverview> {
  const [r] = await a.sql`SELECT * FROM lb_admin_overview(${a.adminHash})`;
  return {
    users: num(r!.users),
    users7d: num(r!.users_7d),
    users30d: num(r!.users_30d),
    personalWorkspaces: num(r!.tenants_personal),
    businessWorkspaces: num(r!.tenants_business),
    paidPersonal: num(r!.paid_personal),
    paidBusiness: num(r!.paid_business),
    paidMulti: num(r!.paid_multi),
    pluginPro: num(r!.plugin_pro),
    pastDue: num(r!.past_due),
    bankLinked: num(r!.bank_linked),
  };
}

export interface AdminUserRow {
  id: string;
  email: string;
  name: string | null;
  createdAt: Date;
  lastSignIn: Date | null;
  workspaces: number;
}

export async function adminUsers(a: AdminCtx, search: string | null, limit = 100): Promise<AdminUserRow[]> {
  const q = (search ?? "").trim().slice(0, 120) || null;
  const rows = await a.sql`SELECT * FROM lb_admin_users(${a.adminHash}, ${q}, ${limit})`;
  return rows.map((r) => ({ id: r.id, email: r.email, name: r.name, createdAt: new Date(r.created_at), lastSignIn: date(r.last_sign_in), workspaces: num(r.workspaces) }));
}

export interface AdminUser extends AdminUserRow {
  emailConfirmedAt: Date | null;
  liveSessions: number;
}

export async function adminUser(a: AdminCtx, userId: string): Promise<AdminUser | null> {
  if (!UUID.test(userId)) return null;
  const [r] = await a.sql`SELECT * FROM lb_admin_user(${a.adminHash}, ${userId})`;
  if (!r) return null;
  const [w] = await a.sql`SELECT count(*)::int AS n FROM lb_admin_tenants(${a.adminHash}, ${null}, ${userId}, ${500})`;
  return {
    id: r.id,
    email: r.email,
    name: r.name,
    createdAt: new Date(r.created_at),
    emailConfirmedAt: date(r.email_confirmed_at),
    lastSignIn: date(r.last_sign_in),
    liveSessions: num(r.live_sessions),
    workspaces: num(w?.n),
  };
}

export interface AdminWorkspaceRow {
  id: string;
  name: string;
  mode: string;
  createdAt: Date;
  ownerEmail: string | null;
  /** The looked up login's role here, when listing one login's workspaces. */
  role: string | null;
  plan: string;
  planStatus: string;
  billingInterval: string | null;
  stripeStatus: string | null;
  currentPeriodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
  stripeCustomerId: string | null;
  members: number;
  bank: "yes" | "no" | "needs_relink";
  lastCheckupAt: Date | null;
  lastCheckupKind: string | null;
  lastCheckupState: string | null;
}

export async function adminWorkspaces(a: AdminCtx, opts: { search?: string | null; userId?: string | null; limit?: number } = {}): Promise<AdminWorkspaceRow[]> {
  const q = (opts.search ?? "").trim().slice(0, 120) || null;
  const user = opts.userId && UUID.test(opts.userId) ? opts.userId : null;
  if (opts.userId && !user) return [];
  const rows = await a.sql`SELECT * FROM lb_admin_tenants(${a.adminHash}, ${q}, ${user}, ${opts.limit ?? 100})`;
  return rows.map(workspaceRow);
}

/** A workspace row of any admin workspace function, mapped for the pages. */
export function workspaceRow(r: Record<string, any>): AdminWorkspaceRow {
  return {
    id: r.id,
    name: r.name,
    mode: r.mode,
    createdAt: new Date(r.created_at),
    ownerEmail: r.owner_email ?? null,
    role: r.role ?? null,
    plan: r.plan ?? "free",
    planStatus: r.plan_status ?? "active",
    billingInterval: r.billing_interval ?? null,
    stripeStatus: r.stripe_status ?? null,
    currentPeriodEnd: date(r.current_period_end),
    cancelAtPeriodEnd: Boolean(r.cancel_at_period_end),
    stripeCustomerId: r.stripe_customer_id ?? null,
    members: num(r.members),
    bank: r.bank as AdminWorkspaceRow["bank"],
    lastCheckupAt: date(r.last_checkup_at),
    lastCheckupKind: r.last_checkup_kind ?? null,
    lastCheckupState: r.last_checkup_state ?? null,
  };
}

export interface AdminAuditEntry {
  at: Date;
  action: string;
  targetType: string;
  actor: string | null;
}

/** A workspace's recent audit entries, without before or after values. */
export async function adminWorkspaceAudit(a: AdminCtx, tenantId: string, limit = 20): Promise<AdminAuditEntry[]> {
  if (!UUID.test(tenantId)) return [];
  const rows = await a.sql`SELECT * FROM lb_admin_tenant_audit(${a.adminHash}, ${tenantId}, ${limit})`;
  return rows.map((r) => ({ at: new Date(r.at), action: r.action, targetType: r.target_type, actor: r.actor ?? null }));
}

export interface AdminHealth {
  stripeLastEventAt: Date | null;
  stripeEvents24h: number;
  banksActive: number;
  banksNeedsRelink: number;
  banksWithError: number;
  banksOldestSyncAt: Date | null;
  mailFailures24h: number;
  mailLastFailureAt: Date | null;
  mailLastError: string | null;
  checkups24h: number;
  checkupsFailed24h: number;
  scheduledOn: number;
  cron: { job: string; startedAt: Date; finishedAt: Date; outcome: string; counts: Record<string, number>; error: string | null }[];
}

export async function adminHealth(a: AdminCtx, cronLimit = 20): Promise<AdminHealth> {
  const [h] = await a.sql`SELECT * FROM lb_admin_health(${a.adminHash})`;
  const cron = await a.sql`SELECT * FROM lb_admin_cron_runs(${a.adminHash}, ${cronLimit})`;
  return {
    stripeLastEventAt: date(h!.stripe_last_event_at),
    stripeEvents24h: num(h!.stripe_events_24h),
    banksActive: num(h!.banks_active),
    banksNeedsRelink: num(h!.banks_needs_relink),
    banksWithError: num(h!.banks_with_error),
    banksOldestSyncAt: date(h!.banks_oldest_sync_at),
    mailFailures24h: num(h!.mail_failures_24h),
    mailLastFailureAt: date(h!.mail_last_failure_at),
    mailLastError: h!.mail_last_error ?? null,
    checkups24h: num(h!.checkups_24h),
    checkupsFailed24h: num(h!.checkups_failed_24h),
    scheduledOn: num(h!.scheduled_on),
    cron: cron.map((r) => ({
      job: r.job,
      startedAt: new Date(r.started_at),
      finishedAt: new Date(r.finished_at),
      outcome: r.outcome,
      counts: Object.fromEntries(Object.entries((r.counts ?? {}) as Record<string, unknown>).map(([k, v]) => [k, num(v)])),
      error: r.error ?? null,
    })),
  };
}

export interface AdminLogEntry {
  at: Date;
  adminEmail: string;
  action: string;
  targetType: string | null;
  targetId: string | null;
  detail: Record<string, unknown> | null;
}

export async function adminAuditLog(a: AdminCtx, limit = 200): Promise<AdminLogEntry[]> {
  const rows = await a.sql`SELECT * FROM lb_admin_audit(${a.adminHash}, ${limit})`;
  return rows.map((r) => ({ at: new Date(r.at), adminEmail: r.admin_email, action: r.action, targetType: r.target_type ?? null, targetId: r.target_id ?? null, detail: r.detail ?? null }));
}

/** Send a login the normal password reset email, and audit it. False when the login is unknown or the hourly limit is reached. */
export async function adminSendPasswordReset(a: AdminCtx, mailer: Mailer, userId: string, appUrl: string): Promise<boolean> {
  const u = await adminUser(a, userId);
  if (!u) return false;
  let sent = false;
  const counting: Mailer = {
    live: mailer.live,
    async send(m) {
      const r = await mailer.send(m);
      sent = r === "sent";
      return r;
    },
  };
  await requestPasswordReset(a.sql, counting, u.email, appUrl);
  await adminLog(a, "admin.password_reset", { type: "user", id: userId }, { outcome: sent ? "sent" : "not_sent" });
  return sent;
}

/** Record one scheduler run for the health page. Never throws: a log problem must not fail the run. */
export async function recordCronRun(
  sql: Sql,
  run: { job: string; startedAt: Date; finishedAt: Date; outcome: "ok" | "failed"; counts?: Record<string, number>; error?: string | null },
): Promise<void> {
  try {
    const counts: Record<string, number> = {};
    for (const [k, v] of Object.entries(run.counts ?? {})) if (/^[A-Za-z_]{1,30}$/.test(k) && Number.isFinite(v)) counts[k] = v;
    await sql`SELECT lb_cron_run_record(${run.job}, ${run.startedAt}, ${run.finishedAt}, ${run.outcome}, ${sql.json(counts)}, ${run.error ?? null})`;
  } catch (e) {
    console.error("cron run log failed", { error: (e as Error).message });
  }
}

/**
 * A mailer that notes each refused send (the error only, never the recipient or body) for the
 * health page, then passes the error on as before.
 */
export function mailerWithFailureLog(inner: Mailer, sql: () => Sql): Mailer {
  return {
    live: inner.live,
    async send(m) {
      try {
        return await inner.send(m);
      } catch (e) {
        try {
          await sql()`SELECT lb_mail_failure_record(${((e as Error).message ?? "error").slice(0, 200)})`;
        } catch (logError) {
          console.error("mail failure log failed", { error: (logError as Error).message });
        }
        throw e;
      }
    },
  };
}

// Admin sign in by emailed code only (12/26/2026). The visitor types an admin email on
// /admin, gets a six digit code by email, and enters it. The code is tied to the browser
// that asked (a random browser token in a short lived cookie), not to any login.

const BROWSER = /^[A-Za-z0-9_-]{20,100}$/;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const emailCodeHash = (email: string, browserHash: string, code: string) => tokenHash(`admin-email:${email}:${browserHash}:${code}`);

/** A new random browser token for the admin sign in cookie. */
export const newAdminBrowserToken = () => randomBytes(32).toString("base64url");

const cleanEmail = (email: string) => email.trim().toLowerCase();

/**
 * Count a code request for any email typed on the admin sign in page (admin or not), so the
 * limit never shows which emails are admin. False when this email had 5 requests, or this
 * internet address 20, in the last 15 minutes.
 */
export async function countAdminCodeRequest(sql: Sql, email: string, ip: string | null): Promise<boolean> {
  const [r] = await sql`SELECT lb_admin_code_request(${cleanEmail(email).slice(0, 254)}, ${ip}) AS ok`;
  return Boolean(r?.ok);
}

/**
 * Email a six digit code to an admin email, for the browser that asked. Call only after the
 * email is checked against ADMIN_EMAILS and the request is counted. "limited" after five
 * codes in an hour; "no_mail" when email is not set up.
 */
export async function startAdminEmailCode(sql: Sql, mailer: Mailer, email: string, browserToken: string, now = new Date()): Promise<"sent" | "limited" | "no_mail"> {
  const e = cleanEmail(email);
  if (!EMAIL.test(e) || !BROWSER.test(browserToken)) return "limited";
  if (!mailer.live) return "no_mail";
  const [u] = await sql`SELECT lb_admin_email_user(${e}) AS id`;
  if (!u?.id) return "limited";
  const browserHash = tokenHash(browserToken);
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const expires = new Date(now.getTime() + CODE_MINUTES * 60_000);
  const [r] = await sql`SELECT lb_admin_email_challenge_start(${e}, ${u.id as string}, ${browserHash}, ${emailCodeHash(e, browserHash, code)}, ${expires}) AS ok`;
  if (!r?.ok) return "limited";
  await mailer.send(adminEmailCodeMail(e, code));
  return "sent";
}

export function adminEmailCodeMail(to: string, code: string): Mail {
  return simpleMail(to, `Your Living Budget admin code: ${code}`, [
    `Your admin sign in code is ${code}. It works once, for ${CODE_MINUTES} minutes, in the browser where you asked for it.`,
    "If you did not ask for it, you can ignore this email. Nobody can get in without the code.",
  ]);
}

/** Check a code typed on the admin sign in page. A right code returns a new admin token for the cookie; anything else null. */
export async function finishAdminEmailCode(sql: Sql, email: string, browserToken: string, code: string, now = new Date()): Promise<string | null> {
  const e = cleanEmail(email);
  if (!EMAIL.test(e) || !BROWSER.test(browserToken)) return null;
  const c = code.replace(/\s+/g, "");
  if (!/^\d{6}$/.test(c)) return null;
  const browserHash = tokenHash(browserToken);
  const token = randomBytes(32).toString("base64url");
  const expires = new Date(now.getTime() + ADMIN_HOURS * 3_600_000);
  const [r] = await sql`SELECT lb_admin_email_challenge_finish(${e}, ${browserHash}, ${emailCodeHash(e, browserHash, c)}, ${tokenHash(token)}, ${expires}) AS user_id`;
  return r?.user_id ? token : null;
}

/**
 * The admin context for the lb_admin cookie alone, or null when it is not a live admin
 * session or the admin's email is no longer on ADMIN_EMAILS.
 */
export async function resolveAdminCookie(sql: Sql, adminToken: string, env: Record<string, string | undefined> = process.env): Promise<AdminCtx | null> {
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(adminToken)) return null;
  const adminHash = tokenHash(adminToken);
  const [r] = await sql`SELECT * FROM lb_admin_session_who(${adminHash})`;
  if (!r?.user_id) return null;
  const email = String(r.email ?? "").toLowerCase();
  if (!adminEmails(env).has(email)) return null;
  return { sql, adminHash, userId: r.user_id as string, email };
}
