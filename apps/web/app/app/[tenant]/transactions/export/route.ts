import { BANK_TWO_STEP_DOWNLOAD, bankDownloadBlocked } from "@/lib/bank-two-step";
import { transactionsExport } from "@livingbudget/core";
import { addMonths, rangeLabel } from "@livingbudget/engine";
import { limitExport } from "@/lib/export/limit";
import { exportResponse, formatOf } from "@/lib/export/respond";
import { download, toCsv, toXlsx, XLSX_TYPE } from "@/lib/export/sheet";
import { transactionsTable } from "@/lib/export/tables";
import { inTenant, todayIn } from "@/lib/server";

export const dynamic = "force-dynamic";

const blocked = () => new Response(BANK_TWO_STEP_DOWNLOAD, { status: 403, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });

const MONTH = /^\d{4}-\d{2}$/;

/**
 * Transactions from ?from=YYYY-MM to ?to=YYYY-MM, as Excel or CSV (?format=csv).
 * Default: the twelve months ending this month, in the workspace's time zone.
 */
export async function GET(req: Request, { params }: { params: Promise<{ tenant: string }> }) {
  const { tenant } = await params;
  const url = new URL(req.url);
  const limited = await limitExport();
  if (limited) return limited;
  if (await bankDownloadBlocked(tenant)) return blocked();
  return exportResponse(async () => {
    const { rows, from, to } = await inTenant(tenant, async (tx, c) => {
      const [t] = await tx`SELECT timezone FROM tenants`;
      const now = todayIn(t!.timezone as string).slice(0, 7);
      const qTo = url.searchParams.get("to");
      const qFrom = url.searchParams.get("from");
      const to = qTo && MONTH.test(qTo) ? qTo : now;
      const from = qFrom && MONTH.test(qFrom) ? qFrom : addMonths(to, -11);
      return { rows: await transactionsExport(tx, c, from, to), from, to };
    });
    const table = transactionsTable(rows, `Transactions, ${rangeLabel(from, to)}`);
    const name = from === to ? `transactions-${from}` : `transactions-${from}-to-${to}`;
    if (formatOf(url) === "csv") return download(toCsv(table), `${name}.csv`, "text/csv; charset=utf-8");
    return download(await toXlsx([table], { title: table.title! }), `${name}.xlsx`, XLSX_TYPE);
  });
}
