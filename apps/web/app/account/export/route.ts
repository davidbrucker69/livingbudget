import { exportMyAccount } from "@livingbudget/core";
import { limitExport } from "@/lib/export/limit";
import { download } from "@/lib/export/sheet";
import { requireUser, sql } from "@/lib/server";

export const dynamic = "force-dynamic";

/** The login's own record and its memberships, as JSON. */
export async function GET() {
  const { userId } = await requireUser("/account");
  const limited = await limitExport();
  if (limited) return limited;
  const data = await exportMyAccount(sql(), userId);
  return download(JSON.stringify(data, null, 2), `living-budget-account-${new Date().toISOString().slice(0, 10)}.json`, "application/json; charset=utf-8");
}
