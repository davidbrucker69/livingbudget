"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createTenant, signIn, signOut, signUp } from "@livingbudget/core";
import { messageOf, requireUser, SESSION_COOKIE, setSession, sql } from "@/lib/server";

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
  await setSession(s!.token);
  redirect("/app");
}

export async function signInAction(f: FormData) {
  const s = await signIn(sql(), text(f, "email"), text(f, "password"));
  if (!s) back("/signin", "That email and password do not match.");
  await setSession(s!.token);
  redirect("/app");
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
