import { bankMfaState, callerIn, tenantNeedsBankMfa } from "@livingbudget/core";
import { withTenant } from "@livingbudget/db";
import { cookies } from "next/headers";
import { requireUser, SESSION_COOKIE, sql } from "./server";

/**
 * Downloads are not wrapped by the budget layout, so they check two-step sign in here.
 * True when this budget needs two-step sign in for linked banks and this session lacks it.
 */
export async function bankDownloadBlocked(tenant: string): Promise<boolean> {
  if (!/^[0-9a-f-]{36}$/i.test(tenant)) return false;
  const { userId } = await requireUser();
  const token = (await cookies()).get(SESSION_COOKIE)?.value ?? "";
  if ((await bankMfaState(sql(), userId, token)) === "ok") return false;
  try {
    return await withTenant(sql(), { tenantId: tenant, userId }, async (tx) => (await callerIn(tx, userId, tenant), await tenantNeedsBankMfa(tx)));
  } catch {
    return false;
  }
}

export const BANK_TWO_STEP_DOWNLOAD = "Linked banks need two-step sign in. Open this budget in Living Budget to set it up.";
