import { adminAuditLog } from "@livingbudget/core";
import { requireAdmin, when } from "@/lib/admin";
import { AdminNav } from "../nav";

export default async function AdminAudit() {
  const a = await requireAdmin("/admin/audit");
  const rows = await adminAuditLog(a, 300);
  return (
    <>
      <h1>Admin log</h1>
      <AdminNav current="/admin/audit" />
      <p className="muted">Every admin sign in, page view, lookup and action, newest first. Entries cannot be changed or deleted.</p>
      <div className="admin-table">
        <table>
          <thead>
            <tr>
              <th>When</th>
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
