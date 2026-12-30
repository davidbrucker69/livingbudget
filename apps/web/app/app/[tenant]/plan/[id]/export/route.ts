import { BANK_TWO_STEP_DOWNLOAD, bankDownloadBlocked } from "@/lib/bank-two-step";
import { businessPlanExport } from "@livingbudget/core";
import { fileSlug } from "@/lib/export/labels";
import { limitExport } from "@/lib/export/limit";
import { exportResponse, formatOf } from "@/lib/export/respond";
import { download, toCsv, toXlsx, XLSX_TYPE } from "@/lib/export/sheet";
import { booksTable, checkupLogTable, overheadTable, salesTable } from "@/lib/export/tables";
import { inTenant } from "@/lib/server";

export const dynamic = "force-dynamic";

/**
 * A business plan. Excel: sales, overhead, the books by month and every checkup change.
 * CSV: one of those, picked by ?table=sales|overhead|books|checkups.
 */
export async function GET(req: Request, { params }: { params: Promise<{ tenant: string; id: string }> }) {
  const { tenant, id } = await params;
  const url = new URL(req.url);
  const limited = await limitExport();
  if (limited) return limited;
  if (await bankDownloadBlocked(tenant)) return new Response(BANK_TWO_STEP_DOWNLOAD, { status: 403, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
  return exportResponse(async () => {
    const { data, timezone } = await inTenant(tenant, async (tx, c) => ({
      data: await businessPlanExport(tx, c, id),
      timezone: (await tx`SELECT timezone FROM tenants`)[0]!.timezone as string,
    }));
    const tables = { sales: salesTable(data), overhead: overheadTable(data), books: booksTable(data), checkups: checkupLogTable(data.checkups, timezone, "year") };
    const base = `${fileSlug(data.budget.name)}${data.budget.name.includes(String(data.budget.budgetYear)) ? "" : `-${data.budget.budgetYear}`}`;
    if (formatOf(url) === "csv") {
      const which = (url.searchParams.get("table") ?? "overhead") as keyof typeof tables;
      const t = tables[which] ?? tables.overhead;
      return download(toCsv(t), `${base}-${fileSlug(t.name).toLowerCase()}.csv`, "text/csv; charset=utf-8");
    }
    return download(await toXlsx([tables.sales, tables.overhead, tables.books, tables.checkups], { title: data.budget.name }), `${base}.xlsx`, XLSX_TYPE);
  });
}
