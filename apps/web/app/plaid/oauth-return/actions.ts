"use server";

import { bankMfaState } from "@livingbudget/core";
import { requireUser, sql } from "@/lib/server";
import { clearPlaidCookie, pendingPlaidCookie } from "@/lib/plaid-oauth-cookie";
import { finishLink, finishRelink } from "../../app/[tenant]/money-actions";

export async function clearPlaidLink(id: string): Promise<void> {
  const { userId } = await requireUser();
  if (typeof id !== "string") return;
  await clearPlaidCookie(userId, id);
}

export async function completePlaidReturn(id: string, publicToken: string): Promise<{ destination?: string; error?: string; expired?: boolean }> {
  const user = await requireUser();
  if ((await bankMfaState(sql(), user.userId, user.token)) !== "ok") {
    return { error: "Linked banks need two-step sign in. Open Linked banks to set it up." };
  }
  const pending = await pendingPlaidCookie(user.userId);
  if (pending.status !== "ok" || pending.link.id !== id) return { expired: true };
  const p = pending.link;

  // The original actions check sign in, two-step sign in and permission in this budget again.
  const r = p.connectionId ? await finishRelink(p.tenant, p.connectionId) : await finishLink(p.tenant, publicToken);
  await clearPlaidCookie(user.userId, p.id);
  const q = new URLSearchParams();
  if (r.error) q.set("error", r.error);
  else if (r.note) q.set("note", r.note);
  const path = "/app/" + encodeURIComponent(p.tenant) + "/banks";
  return { destination: q.size ? path + "?" + q.toString() : path };
}
