"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ADMIN_SESSION_SECONDS, LbError, adminSendPasswordReset, endAdmin, finishAdminCheck, sendCampaign, sendCampaignTest, startAdminCheck } from "@livingbudget/core";
import { ADMIN_COOKIE, adminCtx, requireAdminLogin } from "@/lib/admin";
import { sql } from "@/lib/server";
import { appUrl, mailer } from "@/lib/services";

const say = (path: string, key: "error" | "note", message: string) => `${path}?${key}=${encodeURIComponent(message)}`;

/** Email the admin sign in code to the signed in, allowlisted login. */
export async function sendAdminCodeAction() {
  const { userId, token } = await requireAdminLogin("/admin/verify");
  const r = await startAdminCheck(sql(), mailer(), userId, token);
  if (r === "no_mail") redirect(say("/admin/verify", "error", "Email is not set up on this server, so no code can be sent."));
  if (r === "limited") redirect(say("/admin/verify", "error", "Five codes were sent in the last hour. Wait a while, then ask again."));
  redirect("/admin/verify?sent=1");
}

export async function verifyAdminCodeAction(f: FormData) {
  const { userId, token } = await requireAdminLogin("/admin/verify");
  const code = String(f.get("code") ?? "");
  const admin = await finishAdminCheck(sql(), userId, token, code);
  if (!admin) redirect(say("/admin/verify", "error", "That code is wrong or has ended. Check it, or ask for a new one.") + "&sent=1");
  (await cookies()).set(ADMIN_COOKIE, admin!, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/admin",
    maxAge: ADMIN_SESSION_SECONDS,
  });
  redirect("/admin");
}

export async function adminSignOutAction() {
  const jar = await cookies();
  const admin = jar.get(ADMIN_COOKIE)?.value;
  if (admin) await endAdmin(sql(), admin);
  jar.delete({ name: ADMIN_COOKIE, path: "/admin" });
  redirect("/app");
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

const CAMPAIGNS_PAGE = "/admin/campaigns";
const people = (n: number) => `${n} ${n === 1 ? "person" : "people"}`;

/** One copy of a campaign email to the admin's own address. */
export async function campaignTestAction(key: string) {
  const ctx = await adminCtx(CAMPAIGNS_PAGE);
  const { email } = await requireAdminLogin(CAMPAIGNS_PAGE);
  let to: string;
  try {
    const ok = await sendCampaignTest(ctx, mailer(), key, email, appUrl());
    to = ok ? say(CAMPAIGNS_PAGE, "note", `Test sent to ${email}.`) : say(CAMPAIGNS_PAGE, "error", "Email is not set up on this server, so nothing was sent.");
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
