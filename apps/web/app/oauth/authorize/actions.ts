"use server";

import { redirect } from "next/navigation";
import { ASSISTANT_SCOPES, createAuthorizationCode, type AssistantScope } from "@livingbudget/core";
import { messageOf, requireUser, sql } from "@/lib/server";
import { AUTHORIZE_FIELDS, backTo, checkAuthorize } from "./request";

export async function answerAuthorize(f: FormData) {
  const p: Record<string, string | undefined> = {};
  for (const k of AUTHORIZE_FIELDS) {
    const v = f.get(k);
    if (typeof v === "string" && v !== "") p[k] = v;
  }
  const query = new URLSearchParams(p as Record<string, string>).toString();
  const { userId } = await requireUser(`/oauth/authorize?${query}`);
  const checked = await checkAuthorize(p);
  if (checked.kind === "page_error") redirect(`/oauth/authorize?${query}`);
  if (checked.kind === "redirect_error") redirect(checked.to);
  if (checked.kind !== "ok") return;

  if (f.get("answer") !== "allow") {
    redirect(backTo(checked.redirectUri, { error: "access_denied", error_description: "The person did not allow the connection.", state: checked.state }));
  }
  const picked = f.getAll("scope_pick").filter((s): s is AssistantScope => typeof s === "string" && (ASSISTANT_SCOPES as readonly string[]).includes(s));
  const scopes = checked.scopes.filter((s) => picked.includes(s));
  let code = "";
  try {
    code = await createAuthorizationCode(sql(), userId, {
      clientId: checked.client.clientId,
      tenantId: String(f.get("tenant") ?? ""),
      redirectUri: checked.redirectUri,
      codeChallenge: checked.codeChallenge,
      scopes,
      resource: checked.resource,
    });
  } catch (e) {
    redirect(`/oauth/authorize?${query}&error=${encodeURIComponent(messageOf(e))}`);
  }
  redirect(backTo(checked.redirectUri, { code, state: checked.state }));
}
