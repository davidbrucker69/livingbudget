"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  changeName,
  changePassword,
  closeTenant,
  confirmTwoStep,
  deleteAccount,
  disableTwoStep,
  regenerateRecoveryCodes,
  requestEmailChange,
  sendEmailConfirmation,
  signOutOtherSessions,
  startTwoStep,
} from "@livingbudget/core";
import { messageOf, requireUser, safeNext, SESSION_COOKIE, sql } from "@/lib/server";
import { appUrl, bankDeps, mailer, stripe } from "@/lib/services";

const text = (f: FormData, k: string) => String(f.get(k) ?? "");

export async function deleteAccountAction(f: FormData) {
  const { userId } = await requireUser("/account");
  try {
    await deleteAccount(sql(), userId, { stripe: stripe(), bank: bankDeps() }, mailer(), { password: text(f, "password"), confirm: text(f, "confirm") });
  } catch (e) {
    redirect(`/account?error=${encodeURIComponent(messageOf(e))}#delete`);
  }
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/?deleted=1");
}

export async function closeTenantAction(tenant: string, f: FormData) {
  const { userId } = await requireUser();
  try {
    await closeTenant(sql(), { userId, tenantId: tenant }, { stripe: stripe(), bank: bankDeps() }, text(f, "password"));
  } catch (e) {
    redirect(`/app/${tenant}/settings?error=${encodeURIComponent(messageOf(e))}#close`);
  }
  redirect(`/app?note=${encodeURIComponent("The budget is closed and its data is deleted.")}`);
}

const go = (path: string, q: Record<string, string>, hash = ""): never => redirect(`${path}?${new URLSearchParams(q).toString()}${hash}`);

export async function resendConfirmAction() {
  const { userId } = await requireUser("/account");
  let r = "";
  try {
    r = await sendEmailConfirmation(sql(), mailer(), userId, appUrl());
  } catch (e) {
    go("/account", { error: messageOf(e) }, "#security");
  }
  const note = r === "confirmed" ? "Your email is already confirmed." : r === "limit" ? "Too many emails sent. Try again in an hour." : r === "sent" ? "Check your email for the link." : "Email is not set up yet, so no link was sent.";
  go("/account", { note }, "#security");
}

export async function changeEmailAction(f: FormData) {
  const { userId } = await requireUser("/account");
  let r = "";
  try {
    r = await requestEmailChange(sql(), mailer(), userId, { password: text(f, "password"), email: text(f, "email") }, appUrl());
  } catch (e) {
    go("/account", { error: messageOf(e) }, "#security");
  }
  go("/account", { note: r === "sent" ? `Check ${text(f, "email").trim()} for a link. Your email changes when you use it.` : "Email is not set up yet, so no link was sent." }, "#security");
}

export async function changeNameAction(f: FormData) {
  const { userId } = await requireUser("/account");
  try {
    await changeName(sql(), userId, text(f, "name"));
  } catch (e) {
    go("/account", { error: messageOf(e) });
  }
  go("/account", { note: "Your name is saved." });
}

export async function changePasswordAction(f: FormData) {
  const { userId, token } = await requireUser("/account");
  if (text(f, "next") !== text(f, "confirm")) go("/account", { error: "The new passwords do not match." }, "#security");
  try {
    await changePassword(sql(), userId, token, { current: text(f, "current"), next: text(f, "next") });
  } catch (e) {
    go("/account", { error: messageOf(e) }, "#security");
  }
  go("/account", { note: "Your password is changed. Other devices were signed out." }, "#security");
}

export async function signOutOthersAction() {
  const { userId, token } = await requireUser("/account");
  const n = await signOutOtherSessions(sql(), userId, token);
  go("/account", { note: n ? `Signed out of ${n} other ${n === 1 ? "session" : "sessions"}.` : "No other sessions were open." }, "#security");
}

export async function startTwoStepAction(f?: FormData) {
  const { userId } = await requireUser("/account");
  const next = f ? safeNext(text(f, "next")) : null;
  try {
    await startTwoStep(sql(), userId);
  } catch (e) {
    go("/account", { error: messageOf(e) }, "#security");
  }
  redirect(next ? `/account/two-step?next=${encodeURIComponent(next)}` : "/account/two-step");
}

export async function confirmTwoStepAction(_prev: { error?: string; codes?: string[] }, f: FormData): Promise<{ error?: string; codes?: string[] }> {
  const { userId, token } = await requireUser("/account");
  try {
    return { codes: await confirmTwoStep(sql(), userId, text(f, "code"), undefined, new Date(), token) };
  } catch (e) {
    return { error: messageOf(e) };
  }
}

export async function disableTwoStepAction(f: FormData) {
  const { userId } = await requireUser("/account");
  try {
    await disableTwoStep(sql(), userId, text(f, "password"));
  } catch (e) {
    go("/account", { error: messageOf(e) }, "#security");
  }
  go("/account", { note: "Two-step sign in is off." }, "#security");
}

export async function newRecoveryCodesAction(_prev: { error?: string; codes?: string[] }, f: FormData): Promise<{ error?: string; codes?: string[] }> {
  const { userId } = await requireUser("/account");
  try {
    return { codes: await regenerateRecoveryCodes(sql(), userId, text(f, "password")) };
  } catch (e) {
    return { error: messageOf(e) };
  }
}
