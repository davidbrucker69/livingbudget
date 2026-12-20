import { randomBytes } from "node:crypto";
import { withTenant, type Sql } from "@livingbudget/db";
import { simpleMail, type Mailer } from "@livingbudget/connectors";
import { hashPassword, tokenHash } from "./auth.js";
import { badInput } from "./errors.js";
import { noticeFooter, noticeRecipients } from "./alerts.js";

// Email: password reset links and the scheduled checkup notice. Neither carries an amount,
// a payee or an account number; the person reads the details after signing in.

const RESET_MINUTES = 60;

/**
 * Email a reset link when the email has a login. The answer is the same either way, so the
 * form never tells whether an email is signed up.
 */
export async function requestPasswordReset(sql: Sql, mailer: Mailer, email: string, appUrl: string, now = new Date()): Promise<void> {
  const e = email.trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e) || e.length > 254) return;
  const token = randomBytes(32).toString("base64url");
  const expires = new Date(now.getTime() + RESET_MINUTES * 60_000);
  const [hit] = await sql`SELECT email, name FROM lb_password_reset_start(${e}, ${tokenHash(token)}, ${expires})`;
  if (!hit) return;
  const url = `${appUrl.replace(/\/$/, "")}/reset?t=${token}`;
  await mailer.send(
    simpleMail(
      hit.email as string,
      "Reset your Living Budget password",
      [
        hit.name ? `Hi ${String(hit.name).slice(0, 60)},` : "Hi,",
        "Someone asked to reset the password for this email. If it was you, choose a new password with the button below. The link works once, for one hour.",
        "If it was not you, you can ignore this email. Your password stays the same.",
      ],
      { label: "Choose a new password", url },
    ),
  );
}

/** Set a new password from a reset link. Every open session ends. */
export async function finishPasswordReset(sql: Sql, token: string, password: string): Promise<boolean> {
  if (!/^[A-Za-z0-9_-]{40,60}$/.test(token)) return false;
  if (password.length < 10 || password.length > 200) throw badInput("Use a password of 10 to 200 characters.");
  const [r] = await sql`SELECT lb_password_reset_finish(${tokenHash(token)}, ${await hashPassword(password)}) AS ok`;
  return Boolean(r?.ok);
}

/** Tell the people who decide that a scheduled checkup has suggestions waiting. Nothing is sent for a checkup with none. */
export async function notifyCheckupReady(sql: Sql, mailer: Mailer, tenantId: string, budgetId: string, appUrl: string): Promise<number> {
  const info = await withTenant(sql, { tenantId }, async (tx) => {
    const [b] = await tx`SELECT b.name, b.mode, t.name AS tenant FROM budgets b JOIN tenants t ON t.id = b.tenant_id WHERE b.id = ${budgetId}`;
    const [n] = await tx`SELECT count(*)::int AS n FROM proposals WHERE budget_id = ${budgetId} AND status = 'open'`;
    const people = await noticeRecipients(tx, "checkup_ready");
    return b ? { budget: b.name as string, mode: b.mode as string, tenant: b.tenant as string, open: Number(n!.n), people } : null;
  });
  if (!info || info.open === 0) return 0;
  const path = info.mode === "business" ? "plan" : "budget";
  const url = `${appUrl.replace(/\/$/, "")}/app/${tenantId}/${path}/${budgetId}`;
  const what = info.open === 1 ? "1 suggestion" : `${info.open} suggestions`;
  let sent = 0;
  for (const p of info.people) {
    const foot = noticeFooter(appUrl, p.userId, tenantId, "checkup_ready");
    const mail = simpleMail(
      p.email,
      `Your checkup is ready: ${what} for ${info.budget}`,
      [
        p.name ? `Hi ${String(p.name).slice(0, 60)},` : "Hi,",
        `The scheduled checkup of ${info.budget} (${info.tenant}) has ${what} waiting. Nothing changes until you accept, edit or decline each one.`,
        "You get this because scheduled checkups are on for this budget. Turn them off on the budget page.",
        foot.line,
      ],
      { label: "Open the checkup", url },
    );
    const r = await mailer.send(foot.url ? { ...mail, unsubscribeUrl: foot.url } : mail);
    if (r === "sent") sent += 1;
  }
  return sent;
}
