import { createHmac, hkdfSync, timingSafeEqual } from "node:crypto";
import { withTenant, type Sql, type Tx } from "@livingbudget/db";
import { simpleMail, type Mailer } from "@livingbudget/connectors";
import { processCaller, requireEdit, requireFeature, type Caller } from "./access.js";
import { audit } from "./audit.js";
import { badInput, forbidden } from "./errors.js";
import { dateIn } from "./schedule.js";
import { personalVsActual } from "./vs-actual.js";

// Spending and bank alerts, and each person's email choices (spec: alerts with a threshold %,
// notices on Paid). Alert emails name the category and the percent of plan, never an amount
// or a payee, like the other notices.

export const NOTICE_KINDS = ["checkup_ready", "spending_alerts", "bank_alerts", "bill_reminders"] as const;
export type NoticeKind = (typeof NOTICE_KINDS)[number];
export const NOTICE_LABELS: Record<NoticeKind, string> = {
  checkup_ready: "A scheduled checkup has suggestions",
  spending_alerts: "A category nears or goes over its plan",
  bank_alerts: "A bank link needs you to sign in again",
  bill_reminders: "A bill is due in the next few days",
};
export const THRESHOLDS = [75, 80, 90, 100] as const;
// Categories that are spending; income, savings, debt payments and goals are not watched.
const WATCHED = new Set(["variable", "fixed_bill"]);
// Default chosen here: alert at 90% of the month's plan, and again once over plan.
export const DEFAULT_THRESHOLD = 90;
const OVER = 101;

export const isNoticeKind = (v: unknown): v is NoticeKind => (NOTICE_KINDS as readonly string[]).includes(String(v));

export interface AlertSettings {
  enabled: boolean;
  thresholdPct: number;
}

export async function alertSettings(tx: Tx): Promise<AlertSettings> {
  const [r] = await tx`SELECT enabled, threshold_pct FROM alert_settings`;
  return { enabled: r ? (r.enabled as boolean) : true, thresholdPct: r ? Number(r.threshold_pct) : DEFAULT_THRESHOLD };
}

const pctOf = (v: unknown): number => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < 50 || n > 100) throw badInput("Pick a percent from 50 to 100.");
  return n;
};

/** Turn spending alerts on or off for the budget, and set the default percent. */
export async function setAlertSettings(tx: Tx, c: Caller, input: { enabled: boolean; thresholdPct: number }): Promise<void> {
  requireFeature(c, "alerts");
  requireEdit(c);
  const pct = pctOf(input.thresholdPct);
  const before = await alertSettings(tx);
  await tx`INSERT INTO alert_settings (tenant_id, enabled, threshold_pct, updated_by, updated_at) VALUES (${c.tenantId}, ${input.enabled}, ${pct}, ${c.userId}, now())
    ON CONFLICT (tenant_id) DO UPDATE SET enabled = EXCLUDED.enabled, threshold_pct = EXCLUDED.threshold_pct, updated_by = EXCLUDED.updated_by, updated_at = now()`;
  await audit(tx, c, "alerts.settings", { type: "tenant", id: c.tenantId }, before, { enabled: input.enabled, thresholdPct: pct });
}

/** A category's choice: "default" follows the budget, "off" never alerts, or a percent. */
export async function setCategoryAlert(tx: Tx, c: Caller, categoryId: string, value: string): Promise<void> {
  requireFeature(c, "alerts");
  requireEdit(c);
  const [cat] = await tx`SELECT id FROM categories WHERE id = ${categoryId}`;
  if (!cat) throw badInput("That category was not found.");
  const mode = value === "default" || value === "off" ? value : "custom";
  const pct = mode === "custom" ? pctOf(value) : null;
  await tx`INSERT INTO category_alerts (tenant_id, category_id, mode, threshold_pct, updated_at)
    VALUES (${c.tenantId}, ${categoryId}, ${mode}, ${pct}, now())
    ON CONFLICT (tenant_id, category_id) DO UPDATE SET mode = EXCLUDED.mode, threshold_pct = EXCLUDED.threshold_pct, updated_at = now()`;
  await audit(tx, c, "alerts.category", { type: "category", id: categoryId }, null, { mode, thresholdPct: pct });
}

export interface AlertRow {
  categoryId: string;
  name: string;
  /** "default", "off" or the category's own percent as text. */
  choice: string;
  /** The percent this category alerts at, or null when it never does. */
  thresholdPct: number | null;
  /** Spent so far this month as a whole percent of plan, or null with no plan. */
  spentPct: number | null;
}

/** Each spending category with its alert choice and how far into its plan it is this month. */
export async function alertOverview(tx: Tx, c: Caller, budgetId: string | null, month: string): Promise<{ settings: AlertSettings; rows: AlertRow[] }> {
  const settings = await alertSettings(tx);
  const choices = new Map((await tx`SELECT category_id, mode, threshold_pct FROM category_alerts`).map((r) => [r.category_id as string, r]));
  const vs = budgetId ? await personalVsActual(tx, c, budgetId, month as never) : null;
  const byCat = new Map((vs?.rows ?? []).map((r) => [r.categoryId, r]));
  const cats = await tx`SELECT id, name, kind FROM categories WHERE active ORDER BY name, id`;
  const rows: AlertRow[] = [];
  for (const cat of cats) {
    if (!WATCHED.has(cat.kind as string)) continue;
    const ch = choices.get(cat.id as string);
    const mode = (ch?.mode as string | undefined) ?? "default";
    const threshold = !settings.enabled || mode === "off" ? null : mode === "custom" ? Number(ch!.threshold_pct) : settings.thresholdPct;
    const v = byCat.get(cat.id as string);
    rows.push({
      categoryId: cat.id as string,
      name: cat.name as string,
      choice: mode === "custom" ? String(ch!.threshold_pct) : mode,
      thresholdPct: threshold,
      spentPct: v && v.plannedCents > 0n ? wholePct(v.actualCents, v.plannedCents) : null,
    });
  }
  return { settings, rows };
}

/** actual / planned as a whole percent, rounded down (so 89.9% never reads as 90%). */
export function wholePct(actual: bigint, planned: bigint): number {
  if (planned <= 0n || actual <= 0n) return 0;
  return Number((actual * 100n) / planned);
}

/** The levels a category has reached: its threshold, and "over plan" once spending passes 100%. */
export function levelsReached(actual: bigint, planned: bigint, threshold: number): number[] {
  if (planned <= 0n) return [];
  const out: number[] = [];
  if (actual * 100n >= planned * BigInt(threshold) && threshold < 100) out.push(threshold);
  if (actual > planned) out.push(OVER);
  else if (threshold === 100 && actual === planned) out.push(100);
  return out;
}

// ---------- Email choices ----------

export async function myNoticePrefs(tx: Tx, c: Caller): Promise<Record<NoticeKind, boolean>> {
  const out = Object.fromEntries(NOTICE_KINDS.map((k) => [k, true])) as Record<NoticeKind, boolean>;
  if (!c.userId) return out;
  for (const r of await tx`SELECT kind, enabled FROM notification_prefs WHERE user_id = ${c.userId}`) out[r.kind as NoticeKind] = r.enabled as boolean;
  return out;
}

export async function setNoticePref(tx: Tx, c: Caller, kind: string, enabled: boolean): Promise<void> {
  if (!c.userId || c.assistant || c.site) throw forbidden("Only a person can change this.");
  if (!isNoticeKind(kind)) throw badInput("Pick an email.");
  await tx`INSERT INTO notification_prefs (user_id, tenant_id, kind, enabled) VALUES (${c.userId}, ${c.tenantId}, ${kind}, ${enabled})
    ON CONFLICT (user_id, tenant_id, kind) DO UPDATE SET enabled = EXCLUDED.enabled, updated_at = now()`;
}

function unsubKey(raw = process.env.LB_SEAL_KEY): Buffer | null {
  if (!raw || raw.trim().length < 32) return null;
  return Buffer.from(hkdfSync("sha256", Buffer.from(raw.trim()), Buffer.alloc(0), "livingbudget:unsubscribe", 32));
}

/** A link that turns one kind of email off for one person in one budget, or null without a key. */
export function unsubscribeUrl(appUrl: string, userId: string, tenantId: string, kind: NoticeKind, raw?: string): string | null {
  const key = unsubKey(raw);
  if (!key) return null;
  return signedUnsubscribe(appUrl, key, `${userId}.${tenantId}.${kind}`);
}

/** A link that turns news (campaign) emails off for one person, or null without a key. The email it was in is noted for that email's report. */
export function newsUnsubscribeUrl(appUrl: string, memberId: string, campaign: string | null = null, raw?: string): string | null {
  const key = unsubKey(raw);
  return key ? signedUnsubscribe(appUrl, key, `${memberId}.all.news${campaign ? `.${campaign}` : ""}`) : null;
}

function signedUnsubscribe(appUrl: string, key: Buffer, body: string): string {
  const sig = createHmac("sha256", key).update(body).digest("base64url").slice(0, 32);
  return `${appUrl.replace(/\/$/, "")}/unsubscribe?t=${Buffer.from(body).toString("base64url")}.${sig}`;
}

/** Use an unsubscribe link. Returns what was turned off, or null for a bad link. */
export async function unsubscribe(sql: Sql, token: string, raw?: string): Promise<{ kind: NoticeKind | "news"; tenantName: string } | null> {
  const key = unsubKey(raw);
  const [b64, sig] = token.split(".");
  if (!key || !b64 || !sig) return null;
  const body = Buffer.from(b64, "base64url").toString("utf8");
  const want = createHmac("sha256", key).update(body).digest("base64url").slice(0, 32);
  if (want.length !== sig.length || !timingSafeEqual(Buffer.from(want), Buffer.from(sig))) return null;
  const [userId, tenantId, kind, campaign] = body.split(".");
  if (!userId || !tenantId) return null;
  if (tenantId === "all" && kind === "news") {
    const [o] = await sql`SELECT lb_news_unsubscribe(${userId}, ${campaign ?? null}) AS ok`;
    return o?.ok ? { kind, tenantName: "" } : null;
  }
  if (!isNoticeKind(kind)) return null;
  const [r] = await sql`SELECT lb_notice_unsubscribe(${userId}, ${tenantId}, ${kind}) AS name`;
  return r?.name ? { kind, tenantName: r.name as string } : null;
}

/** The people who get a kind of notice in the tenant the transaction is in. */
export async function noticeRecipients(tx: Tx, kind: NoticeKind): Promise<{ userId: string; email: string; name: string | null }[]> {
  const rows = await tx`SELECT user_id, email, name FROM lb_notice_recipients(${kind})`;
  return rows.map((r) => ({ userId: r.user_id as string, email: r.email as string, name: (r.name as string | null) ?? null }));
}

/** The footer line every notice ends with, and the link itself. */
export function noticeFooter(appUrl: string, userId: string, tenantId: string, kind: NoticeKind): { line: string; url: string | null } {
  const page = unsubscribeUrl(appUrl, userId, tenantId, kind);
  const where = `${appUrl.replace(/\/$/, "")}/app/${tenantId}/alerts`;
  // The email's own unsubscribe button (List-Unsubscribe) posts to the API; the footer link opens a page.
  const url = page ? page.replace("/unsubscribe?", "/api/unsubscribe?") : null;
  return { line: page ? `Do not want these? Turn them off: ${page} (or choose your emails at ${where}).` : `Choose which emails you get at ${where}.`, url };
}

// ---------- The alert pass (run by the scheduler) ----------

export interface AlertTickResult {
  budgets: number;
  alerts: number;
  emails: number;
  bankAlerts: number;
  failed: number;
}

const hi = (name: string | null) => (name ? `Hi ${name.slice(0, 60)},` : "Hi,");
const monthName = (month: string) => new Date(`${month}-15T12:00:00Z`).toLocaleString("en-US", { month: "long", timeZone: "UTC" });

/**
 * One pass: for every active personal budget on a plan with alerts, find spending categories
 * that reached their percent (or went over plan) this month in the household's time zone,
 * note each once, and email the people who decide. Then tell them about bank links that need
 * signing in again. Safe to run every 15 minutes.
 */
export async function alertTick(sql: Sql, mailer: Mailer, appUrl: string, now = new Date()): Promise<AlertTickResult> {
  const out: AlertTickResult = { budgets: 0, alerts: 0, emails: 0, bankAlerts: 0, failed: 0 };
  const budgets = await sql`SELECT tenant_id, budget_id, timezone FROM lb_alert_budgets()`;
  for (const b of budgets) {
    const tenantId = b.tenant_id as string;
    try {
      const found = await withTenant(sql, { tenantId }, async (tx) => {
        const c = await processCaller(tx, tenantId, "alerts");
        if (!c.features.has("alerts")) return null;
        const month = dateIn(b.timezone as string, now).slice(0, 7);
        const settings = await alertSettings(tx);
        if (!settings.enabled) return null;
        const choices = new Map((await tx`SELECT category_id, mode, threshold_pct FROM category_alerts`).map((r) => [r.category_id as string, r]));
        const vs = await personalVsActual(tx, c, b.budget_id as string, month as never);
        const fresh: { name: string; level: number; pct: number }[] = [];
        for (const r of vs.rows) {
          if (!WATCHED.has(r.kind)) continue;
          const ch = choices.get(r.categoryId);
          if (ch?.mode === "off") continue;
          const threshold = ch?.mode === "custom" ? Number(ch.threshold_pct) : settings.thresholdPct;
          for (const level of levelsReached(r.actualCents, r.plannedCents, threshold)) {
            const pct = wholePct(r.actualCents, r.plannedCents);
            const ins = await tx`INSERT INTO alert_events (tenant_id, budget_id, category_id, month, level, pct)
              VALUES (${tenantId}, ${b.budget_id as string}, ${r.categoryId}, ${`${month}-01`}, ${level}, ${pct})
              ON CONFLICT (budget_id, category_id, month, level) DO NOTHING RETURNING id`;
            if (ins.length) fresh.push({ name: r.name, level, pct });
          }
        }
        if (!fresh.length) return null;
        const [t] = await tx`SELECT name FROM tenants`;
        const [bud] = await tx`SELECT name FROM budgets WHERE id = ${b.budget_id as string}`;
        return { fresh, month, tenant: t!.name as string, budget: bud!.name as string, people: await noticeRecipients(tx, "spending_alerts") };
      });
      out.budgets += 1;
      if (!found) continue;
      out.alerts += found.fresh.length;
      // One line per category, its highest new level only.
      const top = new Map<string, { level: number; pct: number }>();
      for (const f of found.fresh) if ((top.get(f.name)?.level ?? 0) < f.level) top.set(f.name, f);
      const lines = [...top.entries()].map(([name, f]) => (f.level === OVER ? `${name} is over its plan (${f.pct}% spent).` : `${name} has reached ${f.pct}% of its plan.`));
      const over = [...top.values()].some((f) => f.level === OVER);
      const url = `${appUrl.replace(/\/$/, "")}/app/${tenantId}/budget/${b.budget_id as string}`;
      for (const p of found.people) {
        const foot = noticeFooter(appUrl, p.userId, tenantId, "spending_alerts");
        const mail = simpleMail(
          p.email,
          `${over ? "Over plan" : "Spending alert"}: ${[...top.keys()].slice(0, 3).join(", ")}${top.size > 3 ? " and more" : ""}`,
          [hi(p.name), `In ${found.budget} (${found.tenant}) for ${monthName(found.month)}:`, ...lines, foot.line],
          { label: "Open the budget", url },
        );
        if ((await mailer.send(foot.url ? { ...mail, unsubscribeUrl: foot.url } : mail)) === "sent") out.emails += 1;
      }
    } catch (e) {
      out.failed += 1;
      console.error("alert pass failed", { tenantId, error: (e as Error).message });
    }
  }

  const relinks = await sql`SELECT tenant_id, connection_id FROM lb_relink_untold()`;
  for (const r of relinks) {
    const tenantId = r.tenant_id as string;
    try {
      const info = await withTenant(sql, { tenantId }, async (tx) => {
        const c = await processCaller(tx, tenantId, "alerts");
        // Mark it told either way, so a plan without alerts is not checked every pass.
        const [cn] = await tx`UPDATE connections SET relink_notified_at = now() WHERE id = ${r.connection_id as string} AND relink_notified_at IS NULL RETURNING institution`;
        if (!cn || !c.features.has("alerts")) return null;
        const [t] = await tx`SELECT name FROM tenants`;
        return { bank: (cn.institution as string | null) ?? "Your bank", tenant: t!.name as string, people: await noticeRecipients(tx, "bank_alerts") };
      });
      if (!info) continue;
      out.bankAlerts += 1;
      const url = `${appUrl.replace(/\/$/, "")}/app/${tenantId}/banks`;
      for (const p of info.people) {
        const foot = noticeFooter(appUrl, p.userId, tenantId, "bank_alerts");
        const mail = simpleMail(
          p.email,
          `${info.bank.slice(0, 60)} needs you to sign in again`,
          [hi(p.name), `The link to ${info.bank.slice(0, 60)} for ${info.tenant} stopped syncing and needs you to sign in to your bank again. New transactions will not come in until you do.`, foot.line],
          { label: "Sign in to the bank again", url },
        );
        if ((await mailer.send(foot.url ? { ...mail, unsubscribeUrl: foot.url } : mail)) === "sent") out.emails += 1;
      }
    } catch (e) {
      out.failed += 1;
      console.error("bank alert failed", { tenantId, error: (e as Error).message });
    }
  }
  return out;
}
