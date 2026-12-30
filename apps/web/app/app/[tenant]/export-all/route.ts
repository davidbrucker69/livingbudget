import { BANK_TWO_STEP_DOWNLOAD, bankDownloadBlocked } from "@/lib/bank-two-step";
import { exportTenantData } from "@livingbudget/core";
import { limitExport } from "@/lib/export/limit";
import { exportResponse } from "@/lib/export/respond";
import { download } from "@/lib/export/sheet";
import { inTenant } from "@/lib/server";

export const dynamic = "force-dynamic";

const blocked = () => new Response(BANK_TWO_STEP_DOWNLOAD, { status: 403, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });

/** Every record of this budget as one JSON file. Owners and co-owners only. */
export async function GET(_req: Request, { params }: { params: Promise<{ tenant: string }> }) {
  const { tenant } = await params;
  const limited = await limitExport();
  if (limited) return limited;
  if (await bankDownloadBlocked(tenant)) return blocked();
  return exportResponse(async () => {
    const data = await inTenant(tenant, (tx, c) => exportTenantData(tx, c));
    const day = new Date().toISOString().slice(0, 10);
    return download(JSON.stringify(data, null, 2), `living-budget-${tenant.slice(0, 8)}-${day}.json`, "application/json; charset=utf-8");
  });
}
