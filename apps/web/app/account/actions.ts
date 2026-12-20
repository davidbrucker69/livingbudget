"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { closeTenant, deleteAccount } from "@livingbudget/core";
import { messageOf, requireUser, SESSION_COOKIE, sql } from "@/lib/server";
import { bankDeps, mailer, stripe } from "@/lib/services";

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
