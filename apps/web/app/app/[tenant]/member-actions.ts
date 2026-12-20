"use server";

import { redirect } from "next/navigation";
import { changeMemberRole, inviteMember, leaveTenant, removeMember, revokeInvite } from "@livingbudget/core";
import { inTenant, messageOf } from "@/lib/server";
import { appUrl, mailer } from "@/lib/services";

const text = (f: FormData, k: string) => String(f.get(k) ?? "");
const back = (path: string, q: Record<string, string>) => redirect(`${path}?${new URLSearchParams(q).toString()}`);

export async function inviteAction(tenant: string, f: FormData) {
  const path = `/app/${tenant}/people`;
  let out: { url: string; emailed: boolean } = { url: "", emailed: false };
  try {
    out = await inTenant(tenant, (tx, c) => inviteMember(tx, c, mailer(), { email: text(f, "email"), role: text(f, "role") }, appUrl()));
  } catch (e) {
    back(path, { error: messageOf(e) });
  }
  // When email is off, show the link once so the owner can send it themselves.
  back(path, out.emailed ? { note: `Invite sent to ${text(f, "email").trim()}.` } : { note: "Invite made. Email is off, so send this link yourself:", link: out.url });
}

export async function revokeInviteAction(tenant: string, f: FormData) {
  const path = `/app/${tenant}/people`;
  try {
    await inTenant(tenant, (tx, c) => revokeInvite(tx, c, text(f, "invite")));
  } catch (e) {
    back(path, { error: messageOf(e) });
  }
  back(path, { note: "Invite withdrawn." });
}

export async function changeRoleAction(tenant: string, f: FormData) {
  const path = `/app/${tenant}/people`;
  try {
    await inTenant(tenant, (tx, c) => changeMemberRole(tx, c, text(f, "user"), text(f, "role")));
  } catch (e) {
    back(path, { error: messageOf(e) });
  }
  back(path, { note: "Role changed." });
}

export async function removeMemberAction(tenant: string, f: FormData) {
  const path = `/app/${tenant}/people`;
  try {
    await inTenant(tenant, (tx, c) => removeMember(tx, c, text(f, "user")));
  } catch (e) {
    back(path, { error: messageOf(e) });
  }
  back(path, { note: "Removed from this budget." });
}

export async function leaveAction(tenant: string) {
  try {
    await inTenant(tenant, (tx, c) => leaveTenant(tx, c));
  } catch (e) {
    back(`/app/${tenant}/people`, { error: messageOf(e) });
  }
  redirect("/app");
}
