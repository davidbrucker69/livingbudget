import type { Fetch } from "./plaid.js";

// Transactional email through SendGrid's mail send API. With no key, nothing is sent and the
// caller is told so; message bodies are never logged, since they can hold sign in links.

export interface Mail {
  to: string;
  subject: string;
  text: string;
  html?: string;
  /** A link that turns this kind of email off; sent as List-Unsubscribe (one click). */
  unsubscribeUrl?: string;
  /** Opaque ids the mail service hands back with delivery news (see sendgrid-events.ts). */
  ids?: Record<string, string>;
}

export interface Mailer {
  readonly live: boolean;
  send(m: Mail): Promise<"sent" | "not_sent">;
}

export class SendGridMailer implements Mailer {
  readonly live = true;
  private readonly f: Fetch;
  constructor(
    private readonly key: string,
    private readonly from: { email: string; name: string },
    f?: Fetch,
    private readonly replyTo?: string,
  ) {
    this.f = f ?? (globalThis.fetch as unknown as Fetch);
  }

  async send(m: Mail): Promise<"sent" | "not_sent"> {
    const content = [{ type: "text/plain", value: m.text }];
    if (m.html) content.push({ type: "text/html", value: m.html });
    const res = await this.f("https://api.sendgrid.com/v3/mail/send", {
      method: "POST",
      headers: { authorization: `Bearer ${this.key}`, "content-type": "application/json" },
      body: JSON.stringify({
        personalizations: [{ to: [{ email: m.to }] }],
        from: this.from,
        ...(this.replyTo ? { reply_to: { email: this.replyTo, name: this.from.name } } : {}),
        subject: m.subject,
        content,
        // Sign in links must not be rewritten by click tracking.
        tracking_settings: { click_tracking: { enable: false, enable_text: false } },
        ...(m.ids ? { custom_args: m.ids } : {}),
        ...(m.unsubscribeUrl ? { headers: { "List-Unsubscribe": `<${m.unsubscribeUrl}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } } : {}),
      }),
    });
    if (!res.ok) throw new Error(`SendGrid ${res.status}`);
    return "sent";
  }
}

/** Kept for tests and for a server with no email set up. Remembers subjects and recipients only in memory. */
export class NoMailer implements Mailer {
  readonly live = false;
  readonly outbox: Mail[] = [];
  constructor(private readonly keep = false) {}
  async send(m: Mail): Promise<"sent" | "not_sent"> {
    if (this.keep) this.outbox.push(m);
    return "not_sent";
  }
}

export function mailerFromEnv(env: Record<string, string | undefined> = process.env, f?: Fetch): Mailer {
  const key = env.SENDGRID_API_KEY;
  const from = env.MAIL_FROM;
  if (!key || !from || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(from)) return new NoMailer();
  // Many emails say "reply to this email", and MAIL_FROM is a noreply address, so replies go to support.
  return new SendGridMailer(key, { email: from, name: env.MAIL_FROM_NAME || "Living Budget" }, f, env.MAIL_REPLY_TO || "support@livingbudget.com");
}

const ESC: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ESC[c]!);

/** The logo at the top of every HTML email: a hosted PNG, so mail apps that block SVG still show it. */
export const EMAIL_LOGO_HTML = `<p style="margin:0 0 16px"><img src="https://livingbudget.com/brand/email-logo.png" alt="Living Budget" width="220" height="57" style="display:block;width:220px;height:auto;border:0"></p>`;

/** A plain email with one button: text and HTML from the same words. */
export function simpleMail(to: string, subject: string, lines: string[], button?: { label: string; url: string }): Mail {
  const text = [...lines, ...(button ? ["", `${button.label}: ${button.url}`] : []), "", "Living Budget. Patent pending."].join("\n");
  const html = [
    `<div style="font-family:system-ui,sans-serif;font-size:16px;line-height:1.5;color:#3d1645;max-width:520px">`,
    EMAIL_LOGO_HTML,
    ...lines.map((l) => `<p>${escapeHtml(l)}</p>`),
    button
      ? `<p><a href="${escapeHtml(button.url)}" style="display:inline-block;background:#c93426;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none">${escapeHtml(button.label)}</a></p>`
      : "",
    `<p style="color:#6a5069;font-size:13px">Living Budget. Patent pending.</p></div>`,
  ].join("");
  return { to, subject, text, html };
}
