import { BANK_TWO_STEP_DOWNLOAD, bankDownloadBlocked } from "@/lib/bank-two-step";
import { checkupReport } from "@livingbudget/core";
import { fileSlug, isoDay } from "@/lib/export/labels";
import { checkupPdf } from "@/lib/export/pdf";
import { limitExport } from "@/lib/export/limit";
import { exportResponse } from "@/lib/export/respond";
import { download } from "@/lib/export/sheet";
import { inTenant } from "@/lib/server";

export const dynamic = "force-dynamic";

/** The PDF report of one checkup: the changes it suggested, why, what was decided, and the plan before and after. */
export async function GET(_req: Request, { params }: { params: Promise<{ tenant: string; review: string }> }) {
  const { tenant, review } = await params;
  const limited = await limitExport();
  if (limited) return limited;
  if (await bankDownloadBlocked(tenant)) return new Response(BANK_TWO_STEP_DOWNLOAD, { status: 403, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
  return exportResponse(async () => {
    const report = await inTenant(tenant, (tx, c) => checkupReport(tx, c, review));
    const pdf = await checkupPdf(report);
    return download(pdf, `${fileSlug(report.budget.name)}-checkup-${isoDay(report.review.runAt, report.workspace.timezone)}.pdf`, "application/pdf");
  });
}
