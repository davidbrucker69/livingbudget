"use server";

import { redirect } from "next/navigation";
import { acceptInvite } from "@livingbudget/core";
import { requireUser, sql } from "@/lib/server";

export async function acceptInviteAction(f: FormData) {
  const token = String(f.get("t") ?? "");
  const here = `/invite?t=${encodeURIComponent(token)}`;
  const { userId } = await requireUser(here);
  const r = await acceptInvite(sql(), userId, token);
  if ("tenantId" in r) redirect(`/app/${r.tenantId}?joined=1`);
  if (r.error === "email") redirect(`${here}&error=${encodeURIComponent("You are signed in with a different email than the one invited. Sign out, then sign in or create an account with the invited email.")}`);
  redirect(here);
}
