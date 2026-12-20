"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ADMIN_SESSION_SECONDS, adminSendPasswordReset, endAdmin, finishAdminCheck, startAdminCheck } from "@livingbudget/core";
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
