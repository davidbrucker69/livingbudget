"use server";

import { redirect } from "next/navigation";
import { confirmDecisionLink, revokeAssistantConnection } from "@livingbudget/core";
import { dollarsToCents } from "@/lib/money";
import { limitSignedInKind } from "@/lib/rate-limit";
import { inTenant, messageOf, requireUser } from "@/lib/server";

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
