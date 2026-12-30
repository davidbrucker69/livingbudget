"use server";

import { redirect } from "next/navigation";
import { callerIn, confirmDecisionLink, revokeAssistantConnection } from "@livingbudget/core";
import { withTenant } from "@livingbudget/db";
import { dollarsToCents } from "@/lib/money";
import { limitSignedInKind } from "@/lib/rate-limit";
import { inTenant, messageOf, requireUser, sql } from "@/lib/server";
import { plaidReturnPath } from "@/lib/plaid-oauth";

const text = (f: FormData, k: string) => String(f.get(k) ?? "");

/** The person's own answer on a decision link an assistant asked for. */
export async function answerDecision(tenant: string, token: string, f: FormData) {
  const path = `/app/${tenant}/decide/${token}`;
  const choice = text(f, "how");
  let outcome = "";
  try {
    const { userId } = await requireUser();
    await limitSignedInKind(userId, "assistant");
    const r = await inTenant(tenant, async (tx, c) => {
      if (choice === "edit") {
        const cents = dollarsToCents(f.get("amount"));
        if (cents === null) throw new Error("amount");
        return confirmDecisionLink(tx, c, token, { choice: "edit", editedToCents: cents });
      }
      if (choice === "decline" || choice === "cancel") return confirmDecisionLink(tx, c, token, { choice });
      return confirmDecisionLink(tx, c, token, { choice: "accept" });
    });
    outcome = r.outcome;
  } catch (e) {
    const message = (e as Error).message === "amount" ? "Enter your amount like 1,234.56." : messageOf(e);
    redirect(`${path}?error=${encodeURIComponent(message)}`);
  }
  redirect(`${path}?done=${outcome}`);
}

export async function revokeAssistant(tenant: string, f: FormData) {
  const path = `/app/${tenant}/assistants`;
  try {
    const { userId } = await requireUser();
    await limitSignedInKind(userId, "assistant");
    await inTenant(tenant, (tx, c) => revokeAssistantConnection(tx, c, text(f, "connection")));
  } catch (e) {
    redirect(`${path}?error=${encodeURIComponent(messageOf(e))}`);
  }
  redirect(`${path}?note=${encodeURIComponent("The connection is ended. That assistant can no longer reach your budget.")}`);
}

/** Ending an assistant connection is always allowed, including before two-step sign in. */
export async function revokeAssistantBeforeTwoStep(tenant: string, f: FormData) {
  const { userId } = await requireUser();
  const resume = plaidReturnPath(text(f, "plaidReturn"));
  const path = "/bank-two-step?tenant=" + encodeURIComponent(tenant) + (resume ? "&plaidReturn=" + encodeURIComponent(resume) : "");
  let back = path + "&note=" + encodeURIComponent("The connection is ended. That assistant can no longer reach your budget.");
  try {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(tenant)) throw new Error("That budget was not found.");
    const connection = text(f, "connection");
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(connection)) throw new Error("That connection was not found.");
    await limitSignedInKind(userId, "assistant");
    await withTenant(sql(), { tenantId: tenant, userId }, async (tx) => {
      const c = await callerIn(tx, userId, tenant);
      await revokeAssistantConnection(tx, c, connection);
    });
  } catch (e) {
    back = path + "&error=" + encodeURIComponent(messageOf(e));
  }
  redirect(back);
}
