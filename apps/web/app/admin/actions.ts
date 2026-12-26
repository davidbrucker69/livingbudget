"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { ADMIN_SESSION_SECONDS, LbError, adminEmails, adminSendPasswordReset, countAdminCodeRequest, endAdmin, finishAdminEmailCode, newAdminBrowserToken, sendCampaign, sendCampaignTest, setAdminGoal, startAdminEmailCode } from "@livingbudget/core";
import { ADMIN_BROWSER_COOKIE, ADMIN_COOKIE, adminCtx, safeAdminNext } from "@/lib/admin";
import { sql } from "@/lib/server";
import { appUrl, mailer } from "@/lib/services";

const say = (path: string, key: "error" | "note", message: string) => `${path}?${key}=${encodeURIComponent(message)}`;

const secure = () => process.env.NODE_ENV === "production";
const BROWSER_SECONDS = 15 * 60;
const step = (next: string, params: Record<string, string>) => `${next}?${new URLSearchParams(params)}`;

/** Email a code to an admin email. Every email gets the same answer, so the page never shows which emails are admin. */
export async function sendAdminCodeAction(f: FormData) {
  const next = safeAdminNext(f.get("next"));
  const email = String(f.get("email") ?? "").trim().toLowerCase().slice(0, 254);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) redirect(step(next, { error: "Enter an email address." }));
  const jar = await cookies();
  let browser = jar.get(ADMIN_BROWSER_COOKIE)?.value;
  if (!browser || !/^[A-Za-z0-9_-]{20,100}$/.test(browser)) browser = newAdminBrowserToken();
  jar.set(ADMIN_BROWSER_COOKIE, browser, { httpOnly: true, secure: secure(), sameSite: "lax", path: "/admin", maxAge: BROWSER_SECONDS });
  const ip = (await headers()).get("x-real-ip");
  const counted = await countAdminCodeRequest(sql(), email, ip);
  if (!counted) redirect(step(next, { sent: "1", email, error: "Too many codes were asked for. Wait 15 minutes, then try again." }));
  if (adminEmails().has(email)) {
    const r = await startAdminEmailCode(sql(), mailer(), email, browser);
    // The answer stays the same whatever happens, so it never shows which emails are admin.
    if (r !== "sent") console.warn(`admin code not sent: ${r}`);
  }
  redirect(step(next, { sent: "1", email }));
}

export async function verifyAdminCodeAction(f: FormData) {
  const next = safeAdminNext(f.get("next"));
  const email = String(f.get("email") ?? "").trim().toLowerCase().slice(0, 254);
  const code = String(f.get("code") ?? "");
  const jar = await cookies();
  const browser = jar.get(ADMIN_BROWSER_COOKIE)?.value ?? "";
  const admin = browser && adminEmails().has(email) ? await finishAdminEmailCode(sql(), email, browser, code) : null;
  if (!admin) redirect(step(next, { sent: "1", email, error: "That code is wrong or has ended. Check it, or ask for a new one." }));
  jar.set(ADMIN_COOKIE, admin!, {
    httpOnly: true,
    secure: secure(),
    sameSite: "lax",
    path: "/admin",
    maxAge: ADMIN_SESSION_SECONDS,
  });
  jar.delete({ name: ADMIN_BROWSER_COOKIE, path: "/admin" });
  redirect(next);
}

export async function adminSignOutAction() {
  const jar = await cookies();
  const admin = jar.get(ADMIN_COOKIE)?.value;
  if (admin) await endAdmin(sql(), admin);
  jar.delete({ name: ADMIN_COOKIE, path: "/admin" });
  jar.delete({ name: ADMIN_BROWSER_COOKIE, path: "/admin" });
  redirect("/admin");
}

export async function adminPasswordResetAction(userId: string) {
  const ctx = await adminCtx(`/admin/users/${userId}`);
  const sent = await adminSendPasswordReset(ctx, mailer(), userId, appUrl());
  const path = `/admin/users/${encodeURIComponent(userId)}`;
  redirect(
    sent
      ? say(path, "note", "Password reset email sent. The link works once, for one hour.")
      : say(path, "error", "No email went out. Email may be off, or this person already got five reset links in the last hour."),
  );
}

/** Set or clear the goal behind a dial, then open that dial again. */
export async function setGoalAction(key: "monthly_income" | "signups", f: FormData) {
  const ctx = await adminCtx();
  const open = key === "signups" ? "signups" : "income";
  let to = `/admin?open=${open}`;
  try {
    await setAdminGoal(ctx, key === "signups" ? "signups" : "monthly_income", String(f.get("goal") ?? "").slice(0, 40));
  } catch (e) {
    if (!(e instanceof LbError)) throw e;
    to += `&error=${encodeURIComponent(e.message)}`;
  }
  redirect(to);
}

const CAMPAIGNS_PAGE = "/admin/campaigns";
const people = (n: number) => `${n} ${n === 1 ? "person" : "people"}`;

/** One copy of a campaign email to the admin's own address. */
export async function campaignTestAction(key: string) {
  const ctx = await adminCtx(CAMPAIGNS_PAGE);

  let to: string;
  try {
    const ok = await sendCampaignTest(ctx, mailer(), key, ctx.email ?? "", appUrl());
    to = ok ? say(CAMPAIGNS_PAGE, "note", `Test sent to ${ctx.email}.`) : say(CAMPAIGNS_PAGE, "error", "Email is not set up on this server, so nothing was sent.");
  } catch (e) {
    to = say(CAMPAIGNS_PAGE, "error", e instanceof LbError ? e.message : "The test did not go out. See System health.");
  }
  redirect(to);
}

/** Send a campaign to everyone still waiting for it. Needs the word SEND typed in. */
export async function campaignSendAction(key: string, f: FormData) {
  const ctx = await adminCtx(CAMPAIGNS_PAGE);
  if (String(f.get("confirm") ?? "").trim().toUpperCase() !== "SEND") redirect(say(CAMPAIGNS_PAGE, "error", "Type SEND in the box to send it. Nothing was sent."));
  let to: string;
  try {
    const r = await sendCampaign(ctx, mailer(), key, appUrl());
    const bad = r.failed ? ` ${r.failed} did not go out.` : "";
    const left = r.left ? ` ${people(r.left)} still waiting: send again for the rest.` : "";
    to = say(CAMPAIGNS_PAGE, r.stoppedEarly ? "error" : "note", `Sent to ${people(r.sent)}.${bad}${r.stoppedEarly ? " It stopped early because the mail service had a problem. See System health." : ""}${left}`);
  } catch (e) {
    to = say(CAMPAIGNS_PAGE, "error", e instanceof LbError ? e.message : "The send stopped. Check the counts below before sending again.");
  }
  redirect(to);
}
