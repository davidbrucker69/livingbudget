import { escapeHtml, EMAIL_LOGO_HTML, type Mail, type Mailer } from "@livingbudget/connectors";
import { centralTime, sendQuietly, signupNotifyEmail } from "@livingbudget/core";
import {
  computeCheckup,
  driftLabel,
  money,
  signupUrl,
  type CheckupInput,
  type CheckupResult,
  type ToolMode,
} from "./budget-checkup";

// The Budget Checkup report email to the visitor, and the internal lead alert. The internal
// alert is best effort: a mail problem is logged and never fails the visitor's request.

export const modeName = (mode: ToolMode) => (mode === "business" ? "Business" : "Personal");

const clean = (s: string | null | undefined, max = 60) => (s ?? "").replace(/\s+/g, " ").trim().slice(0, max);

interface Row {
  name: string;
  a: string;
  b: string;
  c: string;
  note: string;
}

function tables(r: CheckupResult) {
  const locked: Row[] = r.locked.map((l) => ({ name: l.name, a: money(l.cents), b: money(l.cents), c: money(l.cents), note: "Locked, stays the same" }));
  const flexible: Row[] = r.flexible.map((l) => ({
    name: l.name,
    a: money(l.plannedCents),
    b: money(l.actualCents),
    c: money(l.proposedCents),
    note: l.drifted ? "Drifted " + driftLabel(l.driftCents) : "Within 5% of plan",
  }));
  return { locked, flexible };
}

/** The Budget Checkup report sent to the visitor. */
export function reportMail(to: string, firstName: string | null, input: CheckupInput): Mail {
  const r = computeCheckup(input);
  const first = clean(firstName);
  const business = input.mode === "business";
  const lockedWord = business ? "Locked overhead" : "Locked bills";
  const incomeWord = business ? "Monthly revenue" : "Monthly income";
  const url = signupUrl(input.mode);
  const { locked, flexible } = tables(r);
  const summary: [string, string][] = [
    [incomeWord, money(r.incomeCents)],
    [lockedWord, money(r.lockedTotalCents)],
    ["Flexible spending, planned", money(r.plannedFlexibleCents)],
    ["Flexible spending, actual", money(r.actualFlexibleCents)],
    ["Total monthly drift", driftLabel(r.driftCents)],
    ["Remaining margin after locked and actual flexible", money(r.remainingMarginCents)],
    ["Margin with the proposed next budget", money(r.proposedMarginCents)],
  ];
  const intro = [
    first ? "Hi " + first + "," : "Hi,",
    "Here is your " + modeName(input.mode) + " Budget Checkup from Living Budget.",
    r.verdict,
  ];
  const next =
    "In your proposed next budget, every locked bill stays at its exact amount. Flexible categories that drifted more than 5% move to what you actually spent, and the rest stay as planned. Nothing changes until you say so.";
  const free = input.mode === "personal";
  const trial = free
    ? "Want to do this with your real transactions? Start a Living Budget free, with no card needed."
    : "Want this done for you every month from your real transactions? Start your 30-day free trial of Living Budget. A card is required. Cancel anytime.";
  const button = { label: free ? "Start free" : "Start your 30-day free trial", url };

  const textRows = (rows: Row[], head: [string, string, string]) =>
    rows.map((x) => "  " + x.name + ": " + head[0] + " " + x.a + ", " + head[1] + " " + x.b + ", " + head[2] + " " + x.c + " (" + x.note + ")");
  const text = [
    ...intro,
    "",
    "Summary",
    ...summary.map(([k, v]) => "  " + k + ": " + v),
    "",
    lockedWord,
    ...textRows(locked, ["Amount", "Actual", "Next budget"]),
    "",
    "Flexible categories",
    ...textRows(flexible, ["Planned", "Actual", "Next budget"]),
    "",
    next,
    "",
    trial,
    "",
    button.label + ": " + button.url,
    "",
    "Questions? Reply to this email or write to support@livingbudget.com. A real person replies within one business day.",
    "",
    "Living Budget. Patent pending.",
  ].join("\n");

  const td = "padding:8px 10px;border-bottom:1px solid #c5d4d3;font-size:16px;vertical-align:top";
  const th = "padding:8px 10px;border-bottom:2px solid #0a5f5b;font-size:16px;text-align:left;color:#0a5f5b";
  const htmlTable = (title: string, rows: Row[], head: [string, string, string]) =>
    [
      '<p style="font-size:18px;font-weight:600;color:#0a5f5b;margin:24px 0 8px">' + escapeHtml(title) + "</p>",
      '<table style="border-collapse:collapse;width:100%;font-size:16px">',
      '<tr><th style="' + th + '">Name</th><th style="' + th + '">' + head[0] + '</th><th style="' + th + '">' + head[1] + '</th><th style="' + th + '">' + head[2] + '</th><th style="' + th + '">Note</th></tr>',
      ...rows.map(
        (x) =>
          '<tr><td style="' + td + '">' + escapeHtml(x.name) + '</td><td style="' + td + '">' + escapeHtml(x.a) + '</td><td style="' + td + '">' + escapeHtml(x.b) + '</td><td style="' + td + '">' + escapeHtml(x.c) + '</td><td style="' + td + '">' + escapeHtml(x.note) + "</td></tr>",
      ),
      "</table>",
    ].join("");

  const html = [
    '<div style="font-family:system-ui,sans-serif;font-size:16px;line-height:1.6;color:#3d1645;max-width:640px">',
    EMAIL_LOGO_HTML,
    '<p style="font-size:16px">' + escapeHtml(intro[0]!) + "</p>",
    '<p style="font-size:24px;font-weight:700;color:#0a5f5b;margin:8px 0">Your Budget Checkup report</p>',
    '<p style="font-size:16px">' + escapeHtml(intro[1]!) + "</p>",
    '<p style="font-size:18px;font-weight:600;background:#e6f4f2;border-radius:8px;padding:12px 14px">' + escapeHtml(r.verdict) + "</p>",
    '<table style="border-collapse:collapse;width:100%;font-size:16px">',
    ...summary.map(
      ([k, v]) =>
        '<tr><td style="' + td + ';color:#5a3f5e">' + escapeHtml(k) + '</td><td style="' + td + ';font-weight:600;text-align:right">' + escapeHtml(v) + "</td></tr>",
    ),
    "</table>",
    htmlTable(lockedWord, locked, ["Amount", "Actual", "Next budget"]),
    htmlTable("Flexible categories", flexible, ["Planned", "Actual", "Next budget"]),
    '<p style="font-size:16px;margin-top:20px">' + escapeHtml(next) + "</p>",
    '<p style="font-size:16px">' + escapeHtml(trial) + "</p>",
    '<p style="margin:24px 0"><a href="' + escapeHtml(button.url) + '" style="display:inline-block;background:#c93426;color:#ffffff;font-size:18px;font-weight:600;line-height:24px;padding:12px 24px;border-radius:8px;text-decoration:none">' + escapeHtml(button.label) + "</a></p>",
    '<p style="font-size:16px">Questions? Reply to this email or write to support@livingbudget.com. A real person replies within one business day.</p>',
    '<p style="color:#5a3f5e;font-size:16px">Living Budget. Patent pending.</p></div>',
  ].join("");

  return { to, subject: "Your Living Budget Checkup report (" + modeName(input.mode) + ")", text, html };
}

/** Internal alert: someone asked the free tool to email their checkup report. */
export function leadAlertMail(d: { email: string; firstName: string | null; mode: ToolMode; result: CheckupResult; at: Date }, to = signupNotifyEmail()): Mail {
  const rows: [string, string][] = [
    ["Email", clean(d.email, 254)],
    ["First name", clean(d.firstName) || "Not provided"],
    ["Mode", modeName(d.mode)],
    ["Tool", "Budget Checkup and Drift Calculator"],
    ["Monthly drift", driftLabel(d.result.driftCents)],
    ["Drifted categories", String(d.result.driftedCount)],
    ["Time", centralTime(d.at) + " (Central Time)"],
  ];
  const heading = "Someone asked for their Budget Checkup report on livingbudget.com.";
  const text = [heading, "", ...rows.map(([k, v]) => k + ": " + v), "", "Living Budget. Patent pending."].join("\n");
  const html = [
    '<div style="font-family:system-ui,sans-serif;font-size:16px;line-height:1.5;color:#3d1645;max-width:560px">',
    EMAIL_LOGO_HTML,
    '<p style="font-size:20px;font-weight:600">' + escapeHtml(heading) + "</p>",
    '<table style="border-collapse:collapse;font-size:16px">',
    ...rows.map(([k, v]) => '<tr><td style="padding:4px 12px 4px 0;color:#5a3f5e;vertical-align:top">' + escapeHtml(k) + '</td><td style="padding:4px 0">' + escapeHtml(v) + "</td></tr>"),
    "</table>",
    '<p style="color:#5a3f5e;font-size:16px">Living Budget. Patent pending.</p></div>',
  ].join("");
  return { to, subject: "New Budget Checkup lead (" + modeName(d.mode) + "): " + clean(d.email, 254), text, html };
}

export interface ReportDeps {
  mailer: Mailer;
  saveLead: (lead: {
    email: string;
    firstName: string | null;
    mode: ToolMode;
    incomeCents: number;
    lockedTotalCents: number;
    plannedFlexibleCents: number;
    actualFlexibleCents: number;
    driftCents: number;
  }) => Promise<unknown>;
  env?: Record<string, string | undefined>;
  now?: Date;
}

/**
 * Save the lead, email the visitor their report, then send the internal alert. The visitor's
 * email failing is reported back; the internal alert failing never is.
 */
export async function deliverReport(
  deps: ReportDeps,
  lead: { email: string; firstName: string | null; input: CheckupInput },
): Promise<{ saved: boolean; emailed: "sent" | "not_sent" | "failed" }> {
  const result = computeCheckup(lead.input);
  let saved = false;
  try {
    await deps.saveLead({
      email: lead.email,
      firstName: lead.firstName,
      mode: lead.input.mode,
      incomeCents: lead.input.incomeCents,
      lockedTotalCents: result.lockedTotalCents,
      plannedFlexibleCents: result.plannedFlexibleCents,
      actualFlexibleCents: result.actualFlexibleCents,
      driftCents: result.driftCents,
    });
    saved = true;
  } catch (e) {
    console.error("tool lead save failed", { error: (e as Error).message });
  }
  const emailed = await sendQuietly(deps.mailer, reportMail(lead.email, lead.firstName, lead.input), "budget checkup report");
  try {
    await sendQuietly(
      deps.mailer,
      leadAlertMail({ email: lead.email, firstName: lead.firstName, mode: lead.input.mode, result, at: deps.now ?? new Date() }, signupNotifyEmail(deps.env)),
      "budget checkup lead alert",
    );
  } catch (e) {
    console.error("budget checkup lead alert failed", { error: (e as Error).message });
  }
  return { saved, emailed };
}
