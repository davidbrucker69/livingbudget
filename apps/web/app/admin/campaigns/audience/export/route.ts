import { adminLog, audience } from "@livingbudget/core";
import { currentAdmin } from "@/lib/admin";

// A spreadsheet reads a cell that starts with one of these as a formula.
const cell = (v: string) => `"${(/^[=+\-@\t\r]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`;

/** The whole audience as a CSV file. */
export async function GET() {
  const a = await currentAdmin();
  if (!a) return new Response("Not found", { status: 404 });
  const { people, total } = await audience(a, { limit: 50_000 });
  await adminLog(a, "admin.audience_export", null, { count: total });
  const rows = [["Email", "Name", "Kind", "Status", "Joined", "Tags"], ...people.map((p) => [p.email, p.name ?? "", p.kind, p.status, p.joinedAt.toISOString().slice(0, 10), p.tags.join(", ")])];
  return new Response(rows.map((r) => r.map(cell).join(",")).join("\r\n"), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="living-budget-audience.csv"', "Cache-Control": "no-store" },
  });
}
