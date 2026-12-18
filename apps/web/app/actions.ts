"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createTenant, finishPasswordReset, recordSignupInterest, requestPasswordReset, signIn, signOut, signUp } from "@livingbudget/core";
import { messageOf, requireUser, safeNext, SESSION_COOKIE, setSession, sql } from "@/lib/server";
import { appUrl, mailer } from "@/lib/services";

const back = (path: string, message: string) => redirect(`${path}?error=${encodeURIComponent(message)}`);
const text = (f: FormData, k: string) => String(f.get(k) ?? "");

export async function signUpAction(f: FormData) {
  const email = text(f, "email");
  const password = text(f, "password");
  try {
    // A taken email gets the same answer as a new one; the sign in below then decides.
    await signUp(sql(), { email, name: text(f, "name") || null, password });
  } catch (e) {
    back("/signup", messageOf(e));
  }
  const s = await signIn(sql(), email, password);
  if (!s) back("/signin", "That email already has an account. Sign in instead.");
  try {
    // "Tell me when it is ready" from the plugin and licensing cells on the landing page.
    await recordSignupInterest(sql(), s!.userId, text(f, "interest"));
  } catch (e) {
    console.error("signup interest not saved", { error: (e as Error).message });
  }
  await setSession(s!.token);
  redirect("/app");
}

export async function signInAction(f: FormData) {
  const next = safeNext(text(f, "next"));
  const s = await signIn(sql(), text(f, "email"), text(f, "password"));
  if (!s) redirect(`/signin?error=${encodeURIComponent("That email and password do not match.")}${next ? `&next=${encodeURIComponent(next)}` : ""}`);
  await setSession(s!.token);
  redirect(next ?? "/app");
}

export async function forgotAction(f: FormData) {
  try {
    await requestPasswordReset(sql(), mailer(), text(f, "email"), appUrl());
  } catch (e) {
    // The answer below is the same whatever happened, so the form never reveals an account.
    console.error("reset email failed", { error: (e as Error).message });
  }
  redirect("/forgot?sent=1");
}

export async function resetAction(f: FormData) {
  const token = text(f, "t");
  let ok = false;
  try {
    ok = await finishPasswordReset(sql(), token, text(f, "password"));
  } catch (e) {
    redirect(`/reset?t=${encodeURIComponent(token)}&error=${encodeURIComponent(messageOf(e))}`);
  }
  if (!ok) back("/forgot", "That link has ended or was already used. Ask for a new one.");
  redirect("/signin?reset=1");
}

export async function signOutAction() {
  const { userId, token } = await requireUser();
  await signOut(sql(), userId, token);
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/");
}

export async function createTenantAction(f: FormData) {
  const { userId } = await requireUser();
  let id = "";
  try {
    id = await createTenant(sql(), userId, {
      mode: text(f, "mode") === "business" ? "business" : "personal",
      name: text(f, "name"),
      timezone: text(f, "timezone") || undefined,
      acceptTerms: f.get("terms") === "on",
    });
  } catch (e) {
    back("/app", messageOf(e));
  }
  redirect(`/app/${id}`);
}
