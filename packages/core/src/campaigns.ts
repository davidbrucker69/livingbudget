import { escapeHtml, type Mail, type Mailer } from "@livingbudget/connectors";
import { adminLog, type AdminCtx } from "./admin.js";
import { newsUnsubscribeUrl } from "./alerts.js";
import { badInput, notFound } from "./errors.js";

// Campaign (news) emails to people with an account. An admin sends each one by hand from
// /admin/campaigns; nothing here runs on a schedule. Every email has the business mailing
// address and an unsubscribe link, and refuses to go out without them. Who gets one, and the
// at-most-once rule, are in migration 0024.

/** The business mailing address that US law requires in marketing email. */
export const MAILING_ADDRESS = "Living Budget, 15720 S Keeler St, Suite 100, Olathe, KS 66062";

export interface Campaign {
  key: string;
  /** The day it is planned for, shown to the admin. Sending is always by hand. */
  planned: string;
  subject: string;
  preview: string;
  /** Paragraphs; a list is numbered steps. */
  body: (string | string[])[];
  /** Path on the site. */
  button: { label: string; path: string };
  after: string[];
  /** Why the person gets it, when it is not simply for having an account. */
  why?: string;
  /** Who it goes to, for the admin page, when it is not everyone with an account. */
  audience?: string;
}

export const CAMPAIGNS: readonly Campaign[] = [
  {
    key: "new-year-2027-1",
    planned: "Monday, January 4",
    subject: "Start the year from what you really spend",
    preview: "Three steps to a plan you can keep.",
    body: [
      "A new year is a good time to give your budget a fresh start. You do not have to guess at the numbers.",
      [
        "Download October, November, and December from your bank or card website and import the files.",
        "Check that your fixed bills are right, and put in your best guess for the rest.",
        "Run a checkup. It compares your plan with what you really spent and shows the math. Accept each change, type your own number, or decline.",
      ],
    ],
    button: { label: "Open my budget", path: "/app" },
    after: [
      "Not on a paid plan? Your household can use Living Budget free, with no card needed. Paid plans start with a 30-day free trial, which needs a card. After that, Personal is $4.99/mo or $48.00/yr unless you cancel.",
      "Questions? Reply to this email.",
      "Living Budget. Built for Life.",
    ],
  },
  {
    key: "new-year-2027-2",
    planned: "Monday, January 11",
    subject: "One hard week is not a failed budget",
    preview: "Look at the real number, then decide.",
    body: [
      "If the first days of January already went over plan, that is useful to know. It is not a reason to quit.",
      "Pick the one category that is furthest off. Then choose: raise the plan to match real life, or change one habit this month. Either answer is fine, as long as it is yours.",
      "Want a quick look first? The free Budget Checkup shows the gap in each category.",
    ],
    button: { label: "Run a Budget Checkup", path: "/tools/budget-checkup" },
    after: ["Living Budget. Built for Life."],
  },
  {
    // The key's start limits it to the plugin waitlist (migration 0026).
    key: "plugin-waitlist-1",
    planned: "the day the plugin's page is live",
    subject: "The Living Budget plugin for WordPress is ready",
    preview: "Download it, connect your site, and see your budget in WordPress.",
    body: [
      "You asked us to tell you when the WordPress and WooCommerce plugin was ready. It is.",
      [
        "Download the plugin and add it to your WordPress site.",
        "In Living Budget, open your household or business, then WordPress, and make a site key.",
        "Paste the key into the plugin. Your budget and its checkup show up in WordPress.",
      ],
      "On a WooCommerce store, it can also send your orders to Living Budget as store sales. No customer details are sent, and nothing is sent until you turn it on.",
    ],
    button: { label: "Get the plugin", path: "/wordpress" },
    after: ["The plugin is free. Pro is $99.00 per site per year.", "Questions? Reply to this email.", "Living Budget. Built for Life."],
    why: "You are getting this because you asked to hear when the WordPress plugin was ready.",
    audience: "Goes only to people who joined the plugin waitlist.",
  },
];

export function campaignByKey(key: string): Campaign {
  const c = CAMPAIGNS.find((x) => x.key === key);
  if (!c) throw notFound("That email");
  return c;
}

const firstName = (name: string | null) => (name ?? "").trim().split(/\s+/)[0]!.slice(0, 40);

/** The email for one person. Throws when no unsubscribe link can be made. */
export function campaignMail(c: Campaign, to: { userId: string; email: string; name: string | null }, appUrl: string, key?: string): Mail {
  const page = newsUnsubscribeUrl(appUrl, to.userId, key);
  if (!page) throw badInput("Unsubscribe links are not set up on this server (LB_SEAL_KEY), so campaign email is off.");
  const first = firstName(to.name);
  const hello = first ? `Hi ${first},` : "Hi,";
  const url = `${appUrl.replace(/\/$/, "")}${c.button.path}`;
  const why = c.why ?? "You are getting this because you have a Living Budget account.";
  const text = [
    hello,
    ...c.body.map((b) => (typeof b === "string" ? b : b.map((s, i) => `${i + 1}. ${s}`).join("\n"))),
    `${c.button.label}: ${url}`,
    ...c.after,
    `${why}\nUnsubscribe from news emails: ${page}\nPatent pending. ${MAILING_ADDRESS}`,
  ].join("\n\n");
  const p = (s: string) => `<p>${escapeHtml(s)}</p>`;
  const html = [
    `<div style="display:none;max-height:0;overflow:hidden">${escapeHtml(c.preview)}</div>`,
    `<div style="font-family:system-ui,sans-serif;font-size:16px;line-height:1.6;color:#3d1645;max-width:560px">`,
    p(hello),
    ...c.body.map((b) => (typeof b === "string" ? p(b) : `<ol style="padding-left:24px">${b.map((s) => `<li style="margin-bottom:8px">${escapeHtml(s)}</li>`).join("")}</ol>`)),
    `<p style="margin:24px 0"><a href="${escapeHtml(url)}" style="display:inline-block;background:#c93426;color:#ffffff;font-size:18px;font-weight:600;line-height:24px;padding:12px 24px;border-radius:8px;text-decoration:none">${escapeHtml(c.button.label)}</a></p>`,
    ...c.after.map(p),
    `<p style="color:#6a5069;font-size:14px">${escapeHtml(why)} <a href="${escapeHtml(page)}" style="color:#6a5069">Unsubscribe from news emails</a><br>Patent pending. ${escapeHtml(MAILING_ADDRESS)}</p></div>`,
  ].join("");
  // The mail app's own unsubscribe button posts to the API; the footer link opens a page.
  return { to: to.email, subject: c.subject, text, html, unsubscribeUrl: page.replace("/unsubscribe?", "/api/unsubscribe?") };
}

export interface CampaignCounts {
  /** People the next send would reach, including ones the mail service refused before. */
  waiting: number;
  sent: number;
  failed: number;
  /** Claimed, but the outcome was never heard; not tried again, so no one gets two copies. */
  unclear: number;
  optedOut: number;
  /** Logins left out because they never confirmed their email. */
  unconfirmed: number;
}

async function countsRow(a: AdminCtx, key: string) {
  const [r] = await a.sql`SELECT * FROM lb_admin_campaign_counts(${a.adminHash}, ${key})`;
  return r!;
}

export async function campaignCounts(a: AdminCtx, key: string): Promise<CampaignCounts> {
  const r = await countsRow(a, campaignByKey(key).key);
  return { waiting: Number(r.waiting), sent: Number(r.sent), failed: Number(r.failed), unclear: Number(r.unclear), optedOut: Number(r.opted_out), unconfirmed: Number(r.unconfirmed) };
}

/** Send one copy to the admin's own email. It is not counted as a campaign send. */
export async function sendCampaignTest(a: AdminCtx, mailer: Mailer, key: string, email: string, appUrl: string): Promise<boolean> {
  const c = campaignByKey(key);
  const mail = campaignMail(c, { userId: a.userId, email, name: null }, appUrl);
  const r = await mailer.send({ ...mail, subject: `[Test] ${mail.subject}` });
  await adminLog(a, "admin.campaign_test", { type: "campaign", id: key }, { outcome: r });
  return r === "sent";
}

/** Defaults: one press sends at most 200 emails or runs 45 seconds, whichever is first; press again for the rest. */
const MAX_PER_RUN = 200;
const RUN_MS = 45_000;
/** Stop after this many refusals in a row: the mail service is having a problem. */
const MAX_REFUSALS = 3;

export interface CampaignRun {
  sent: number;
  failed: number;
  /** People still waiting after this run. */
  left: number;
  stoppedEarly: boolean;
}

/** Send a campaign to the people still waiting for it, one at a time, and audit the run. */
export async function sendCampaign(a: AdminCtx, mailer: Mailer, key: string, appUrl: string, max = MAX_PER_RUN): Promise<CampaignRun> {
  const c = campaignByKey(key);
  if (!mailer.live) throw badInput("Email is not set up on this server, so nothing was sent.");
  // Fails here, before anyone is claimed, when unsubscribe links cannot be made.
  campaignMail(c, { userId: a.userId, email: "check@example.test", name: null }, appUrl);
  const started = (await countsRow(a, key)).at as Date;
  const until = Date.now() + RUN_MS;
  let sent = 0;
  let failed = 0;
  let inARow = 0;
  while (sent + failed < max && inARow < MAX_REFUSALS && Date.now() < until) {
    const [p] = await a.sql`SELECT * FROM lb_admin_campaign_claim(${a.adminHash}, ${key}, ${started})`;
    if (!p) break;
    let status: "sent" | "failed" | null = "sent";
    try {
      if ((await mailer.send(campaignMail(c, { userId: p.user_id, email: p.email, name: p.name }, appUrl))) !== "sent") status = "failed";
    } catch (e) {
      // "SendGrid 4xx" or "5xx" is a clear refusal. Anything else, such as a dropped
      // connection, may have gone out, so it stays claimed and is never sent again.
      status = /^SendGrid \d+/.test((e as Error).message ?? "") ? "failed" : null;
      console.error("campaign send failed", { campaign: key, error: (e as Error).message });
    }
    if (status) await a.sql`SELECT lb_admin_campaign_mark(${a.adminHash}, ${key}, ${p.user_id as string}, ${status})`;
    if (status === "sent") {
      sent += 1;
      inARow = 0;
    } else {
      failed += 1;
      inARow += 1;
    }
  }
  const left = (await campaignCounts(a, key)).waiting;
  await adminLog(a, "admin.campaign_send", { type: "campaign", id: key }, { sent, failed, left });
  return { sent, failed, left, stoppedEarly: inARow >= MAX_REFUSALS };
}
