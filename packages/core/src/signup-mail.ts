import type { Sql } from "@livingbudget/db";
import { escapeHtml, EMAIL_LOGO_HTML, type Mail, type Mailer } from "@livingbudget/connectors";

// Signup emails (105A): an internal alert when someone creates an account and when a trial
// checkout finishes, and one welcome email to each new person. Every send is best effort:
// a mail problem is logged and never fails or blocks signup or the Stripe webhook.

export const SUPPORT_EMAIL = "support@livingbudget.com";
export const APP_HOME_URL = "https://livingbudget.com/app";
export const TRIAL_DAYS = 30;

/** The business mailbox for internal alerts. */
export function signupNotifyEmail(env: Record<string, string | undefined> = process.env): string {
  const set = env.SIGNUP_NOTIFY_EMAIL?.trim();
  return set && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(set) ? set : SUPPORT_EMAIL;
}

const PLAN_LABELS: Record<string, string> = {
  free: "Free",
  personal_paid: "Personal",
  business_paid: "Business Single Entity",
  business_multi: "Business Multi-Entity",
  plugin_pro: "WordPress Pro plugin",
};

export const planLabel = (plan: string | null | undefined) => (plan && PLAN_LABELS[plan]) || "Not chosen";
export const intervalLabel = (interval: string | null | undefined) =>
  interval === "year" || interval === "yearly" ? "Yearly" : interval === "month" || interval === "monthly" ? "Monthly" : "Not chosen";
export const modeLabel = (mode: string | null | undefined) => (mode === "business" ? "Business" : mode === "personal" ? "Personal" : "Not chosen");

/** A time in Central Time, labeled CST or CDT, for example "Dec 19, 2026, 3:51 PM CST". */
export function centralTime(at: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Chicago",
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(at);
}

const clean = (s: string | null | undefined, max = 200) => (s ?? "").replace(/\s+/g, " ").trim().slice(0, max);

export interface AlertDetails {
  name: string | null;
  email: string;
  postalCode: string | null;
  plan: string | null;
  interval: string | null;
  mode: string | null;
  at: Date;
}

function alertMail(to: string, subject: string, heading: string, d: AlertDetails, extra: [string, string][] = []): Mail {
  const rows: [string, string][] = [
    ["Name", clean(d.name, 120) || "Not provided"],
    ["Email", clean(d.email, 254)],
    ["ZIP or postal code", clean(d.postalCode, 16) || "Not provided"],
    ["Plan", planLabel(d.plan)],
    ["Billing", intervalLabel(d.interval)],
    ["Workspace", modeLabel(d.mode)],
    ...extra,
    ["Time", `${centralTime(d.at)} (Central Time)`],
  ];
  const text = [heading, "", ...rows.map(([k, v]) => `${k}: ${v}`), "", "Living Budget. Patent pending."].join("\n");
  const html = [
    `<div style="font-family:system-ui,sans-serif;font-size:16px;line-height:1.5;color:#3d1645;max-width:560px">`,
    EMAIL_LOGO_HTML,
    `<p style="font-size:20px;font-weight:600">${escapeHtml(heading)}</p>`,
    `<table style="border-collapse:collapse;font-size:16px">`,
    ...rows.map(
      ([k, v]) =>
        `<tr><td style="padding:4px 12px 4px 0;color:#5a3f5e;vertical-align:top">${escapeHtml(k)}</td><td style="padding:4px 0">${escapeHtml(v)}</td></tr>`,
    ),
    `</table>`,
    `<p style="color:#6a5069;font-size:13px">Living Budget. Patent pending.</p></div>`,
  ].join("");
  return { to, subject, text, html };
}

/** Internal alert: someone created a new account. */
export function signupAlertMail(d: AlertDetails, to = signupNotifyEmail()): Mail {
  const who = clean(d.name, 120) || clean(d.email, 254);
  return alertMail(to, `New Living Budget signup: ${who}`, "A new account was created on Living Budget.", d);
}

/** Internal alert: a trial checkout finished. */
export function trialCheckoutAlertMail(d: AlertDetails & { trial: boolean }, to = signupNotifyEmail()): Mail {
  const who = clean(d.name, 120) || clean(d.email, 254);
  const subject = d.trial ? `Living Budget trial started: ${who}` : `Living Budget checkout finished: ${who}`;
  const heading = d.trial ? `A ${TRIAL_DAYS}-day free trial started on Living Budget.` : "A checkout finished on Living Budget.";
  return alertMail(to, subject, heading, d);
}

export interface WelcomeOptions {
  name: string | null;
  /** True when the 30-day free trial is active (checkout finished). */
  trialActive: boolean;
  /** True when they started on the Free plan. */
  free?: boolean;
}

/** The welcome email to a new person, with a button to https://livingbudget.com/app. */
export function welcomeMail(to: string, o: WelcomeOptions): Mail {
  const first = clean(o.name, 60);
  const lines = [
    first ? `Hi ${first},` : "Hi,",
    "Welcome to Living Budget.",
    o.trialActive
      ? `Your ${TRIAL_DAYS}-day free trial is active. Let's set up your first budget.`
      : o.free
        ? "Your Free plan is ready, with no card needed. Let's set up your first budget."
        : `Your account is ready. When you pick a plan, your ${TRIAL_DAYS}-day free trial starts at checkout. Let's set up your first budget.`,
    "Living Budget keeps your plan, your actual spending and what is safe to spend in one place, and nothing changes until you accept it.",
    `Questions? Just reply to this email or write to ${SUPPORT_EMAIL}. A real person replies within one business day.`,
    "Glad you are here,",
    "The Living Budget team",
  ];
  const button = { label: "Open my budget", url: APP_HOME_URL };
  const text = [...lines, "", `${button.label}: ${button.url}`, "", "Living Budget. Patent pending."].join("\n");
  const html = [
    `<div style="font-family:system-ui,sans-serif;font-size:16px;line-height:1.6;color:#3d1645;max-width:560px">`,
    EMAIL_LOGO_HTML,
    ...lines.map((l, i) =>
      i === 1
        ? `<p style="font-size:22px;font-weight:600;color:#0a5f5b">${escapeHtml(l)}</p>`
        : `<p style="font-size:16px">${escapeHtml(l)}</p>`,
    ),
    `<p style="margin:24px 0"><a href="${escapeHtml(button.url)}" style="display:inline-block;background:#c93426;color:#ffffff;font-size:18px;font-weight:600;line-height:24px;padding:12px 24px;border-radius:8px;text-decoration:none">${escapeHtml(button.label)}</a></p>`,
    `<p style="color:#6a5069;font-size:16px">Living Budget. Patent pending.</p></div>`,
  ].join("");
  return { to, subject: "Welcome to Living Budget", text, html };
}

/** Send without ever throwing. Logs the failure without the message or any secret. */
export async function sendQuietly(mailer: Mailer, mail: Mail, what: string): Promise<"sent" | "not_sent" | "failed"> {
  try {
    const r = await mailer.send(mail);
    if (r === "not_sent") console.error(`${what} not sent`, { reason: "email is not set up on this server" });
    return r;
  } catch (e) {
    console.error(`${what} failed`, { error: (e as Error).message });
    return "failed";
  }
}

async function claimWelcome(sql: Sql, userId: string): Promise<boolean> {
  const [r] = await sql`SELECT lb_welcome_email_claim(${userId}) AS fresh`;
  return Boolean(r?.fresh);
}

export interface NewSignup {
  userId: string;
  email: string;
  name: string | null;
  postalCode: string | null;
  plan: string | null;
  interval: string | null;
  mode: string | null;
  /** True when signup goes on to Stripe Checkout, so the trial starts there. */
  goesToCheckout: boolean;
  at?: Date;
}

/**
 * After a NEW account is created: the internal signup alert, and, when signup does not go on
 * to checkout, the welcome email (once). Never throws.
 */
export async function notifyNewSignup(sql: Sql, mailer: Mailer, s: NewSignup, env?: Record<string, string | undefined>): Promise<void> {
  try {
    await sendQuietly(
      mailer,
      signupAlertMail(
        { name: s.name, email: s.email, postalCode: s.postalCode, plan: s.plan, interval: s.interval, mode: s.mode, at: s.at ?? new Date() },
        signupNotifyEmail(env),
      ),
      "signup alert",
    );
    if (!s.goesToCheckout && (await claimWelcome(sql, s.userId))) {
      await sendQuietly(mailer, welcomeMail(s.email, { name: s.name, trialActive: false, free: s.plan === "free" }), "welcome email");
    }
  } catch (e) {
    console.error("signup emails failed", { error: (e as Error).message });
  }
}

/**
 * After the webhook applied a checkout.session.completed: the internal trial alert for the
 * Living Budget plans, and the welcome email to the owner (once). The WordPress Pro plugin
 * is a separate product and gets neither. Never throws.
 */
export async function notifyCheckoutCompleted(
  sql: Sql,
  mailer: Mailer,
  ev: { type: string; data: { object: Record<string, unknown> } },
  outcome: string,
  env?: Record<string, string | undefined>,
  at = new Date(),
): Promise<void> {
  try {
    if (ev.type !== "checkout.session.completed" || outcome !== "applied") return;
    const customer = ev.data.object.customer;
    if (typeof customer !== "string" || !customer) return;
    const [t] = await sql`SELECT lb_billing_tenant_of(${customer}) AS tenant_id`;
    const tenantId = (t?.tenant_id as string | null) ?? null;
    if (!tenantId) return;
    const [c] = await sql`SELECT * FROM lb_tenant_owner_contact(${tenantId})`;
    if (!c) return;
    const plan = (c.plan as string | null) ?? null;
    if (!plan || plan === "plugin_pro") return;
    const details = ev.data.object.customer_details as
      | { name?: string | null; email?: string | null; address?: { postal_code?: string | null } | null }
      | null
      | undefined;
    const email = (c.email as string) || clean(details?.email) || "";
    await sendQuietly(
      mailer,
      trialCheckoutAlertMail(
        {
          name: (c.name as string | null) ?? details?.name ?? null,
          email,
          postalCode: (c.postal_code as string | null) ?? details?.address?.postal_code ?? null,
          plan,
          interval: (c.billing_interval as string | null) ?? null,
          mode: (c.mode as string | null) ?? null,
          trial: c.stripe_status === "trialing",
          at,
        },
        signupNotifyEmail(env),
      ),
      "trial checkout alert",
    );
    if (email && (await claimWelcome(sql, c.user_id as string))) {
      await sendQuietly(mailer, welcomeMail(email, { name: (c.name as string | null) ?? null, trialActive: c.stripe_status === "trialing" }), "welcome email");
    }
  } catch (e) {
    console.error("checkout emails failed", { error: (e as Error).message });
  }
}
