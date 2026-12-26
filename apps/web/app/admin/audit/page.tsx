import { adminAuditList } from "@livingbudget/core";
import { when } from "@/lib/admin";
import { listDetail, listQuery, listState, type AdminListParams } from "@/lib/admin-list";
import { ListPages, ListTools, SortHead } from "../clean-up";
import { adminPage } from "../gate";
import { AdminNav } from "../nav";

// Search, filter and sort only. Entries are the record of who did what, so nothing here can be
// archived or deleted.
export default async function AdminAudit({ searchParams }: { searchParams: Promise<AdminListParams> }) {
  const state = listState("audit", await searchParams);
  const g = await adminPage("/admin/audit", searchParams, null, listDetail(state));
  if ("signIn" in g) return g.signIn;
  const { rows, total } = await adminAuditList(g.ctx, listQuery(state));
  const head = { kind: "audit", state } as const;
  return (
    <>
      <h1>Admin log</h1>
      <AdminNav current="/admin/audit" />
      <p className="muted">Every admin sign in, page view, lookup and action. Entries cannot be changed or deleted.</p>
      <ListTools {...head} label="Who, what or details" />
      <ListPages {...head} total={total} shown={rows.length} noun={["entry", "entries"]} />
      <div className="admin-table">
        <table>
          <thead>
            <tr>
              <SortHead {...head} sort="at" first="asc">
                When
              </SortHead>
              <th>Who</th>
              <th>What</th>
              <th>On</th>
              <th>Details</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <td>{when(r.at)}</td>
                <td>{r.adminEmail}</td>
                <td>
                  <code>{r.action}</code>
                </td>
                <td>{r.targetType ? `${r.targetType} ${r.targetId ?? ""}` : ""}</td>
                <td>{r.detail ? Object.entries(r.detail).map(([k, v]) => `${k}: ${String(v)}`).join(", ") : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
