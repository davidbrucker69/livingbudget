import { BANK_TWO_STEP_DOWNLOAD, bankDownloadBlocked } from "@/lib/bank-two-step";
import { personalBudgetExport } from "@livingbudget/core";
import { fileSlug } from "@/lib/export/labels";
import { limitExport } from "@/lib/export/limit";
import { exportResponse, formatOf } from "@/lib/export/respond";
import { download, toCsv, toXlsx, XLSX_TYPE } from "@/lib/export/sheet";
import { checkupLogTable, personalActualTable, personalBudgetTable } from "@/lib/export/tables";
import { inTenant } from "@/lib/server";

export const dynamic = "force-dynamic";

/**
 * A personal budget's year. Excel: the plan by month, plan against actual, and every
 * checkup change. CSV: one of those, picked by ?table=budget|actual|checkups.
 */
export async function GET(req: Request, { params }: { params: Promise<{ tenant: string; id: string }> }) {
  const { tenant, id } = await params;
  const url = new URL(req.url);
  const limited = await limitExport();
  if (limited) return limited;
  if (await bankDownloadBlocked(tenant)) return new Response(BANK_TWO_STEP_DOWNLOAD, { status: 403, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
  return exportResponse(async () => {
    const { data, timezone } = await inTenant(tenant, async (tx, c) => ({
      data: await personalBudgetExport(tx, c, id),
      timezone: (await tx`SELECT timezone FROM tenants`)[0]!.timezone as string,
    }));
    const tables = { budget: personalBudgetTable(data), actual: personalActualTable(data), checkups: checkupLogTable(data.checkups, timezone, "month") };
    const base = `${fileSlug(data.budget.name)}${data.budget.name.includes(String(data.budget.budgetYear)) ? "" : `-${data.budget.budgetYear}`}`;
    if (formatOf(url) === "csv") {
      const which = (url.searchParams.get("table") ?? "budget") as keyof typeof tables;
      const t = tables[which] ?? tables.budget;
      return download(toCsv(t), `${base}-${fileSlug(t.name).toLowerCase()}.csv`, "text/csv; charset=utf-8");
    }
    return download(await toXlsx([tables.budget, tables.actual, tables.checkups], { title: data.budget.name }), `${base}.xlsx`, XLSX_TYPE);
  });
}
