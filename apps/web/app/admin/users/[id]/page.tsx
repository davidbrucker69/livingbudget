import { adminPage } from "../../gate";
import { notFound } from "next/navigation";
import { adminUser, adminWorkspaceAudit, adminWorkspaces } from "@livingbudget/core";
import { ErrorNote } from "@/lib/error";
import { when } from "@/lib/admin";
import { adminPasswordResetAction } from "../../actions";
import { AdminNav } from "../../nav";
import { WorkspaceTable } from "../../workspace-table";

// Support lookup: who the person is, their workspaces, and what happened recently. Budget
// figures, transactions and the audit log's before and after values are never shown.
export default async function AdminUser({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string; note?: string }> }) {
  const { id } = await params;
  const q = await searchParams;
  const g = await adminPage("/admin/users/" + encodeURIComponent(id), searchParams, { type: "user", id: id.slice(0, 64) });
  if ("signIn" in g) return g.signIn;
  const a = g.ctx;
  const u = await adminUser(a, id);
  if (!u) notFound();
  const workspaces = await adminWorkspaces(a, { userId: u.id, limit: 50 });
  const audits = await Promise.all(workspaces.slice(0, 10).map(async (w) => ({ w, entries: await adminWorkspaceAudit(a, w.id, 15) })));
  return (
    <>
      <h1>{u.email}</h1>
      <AdminNav current="/admin/users" />
      <ErrorNote error={q.error} />
      {q.note ? <p className="note">{q.note.slice(0, 300)}</p> : null}
      <div className="card">
        <dl className="admin-facts">
          <dt>Name</dt>
          <dd>{u.name ?? "Not given"}</dd>
          <dt>Signed up</dt>
          <dd>{when(u.createdAt)}</dd>
          <dt>Email confirmed</dt>
          <dd>{u.emailConfirmedAt ? when(u.emailConfirmedAt) : "No"}</dd>
          <dt>Last sign in</dt>
          <dd>{when(u.lastSignIn)}</dd>
          <dt>Signed in now on</dt>
          <dd>
            {u.liveSessions} device{u.liveSessions === 1 ? "" : "s"} or browser{u.liveSessions === 1 ? "" : "s"}
          </dd>
        </dl>
        <form action={adminPasswordResetAction.bind(null, u.id)}>
          <button type="submit">Send a password reset email</button>
        </form>
        <p className="muted">They get the normal reset email. The link works once, for one hour. Nothing changes until they use it.</p>
        <p>
          <a href={`/admin/delete?kind=people&id=${u.id}`}>Delete this person</a>
        </p>
      </div>
      <h2>Workspaces</h2>
      <WorkspaceTable rows={workspaces} showRole />
      <h2>Recent activity</h2>
      {audits.length === 0 ? <p className="muted">No workspaces, so no activity.</p> : null}
      {audits.map(({ w, entries }) => (
        <div className="card" key={w.id}>
          <h3>{w.name}</h3>
          {entries.length ? (
            <div className="admin-table">
              <table>
                <thead>
                  <tr>
                    <th>When</th>
                    <th>What</th>
                    <th>On</th>
                    <th>By</th>
                  </tr>
                </thead>
                <tbody>
                  {entries.map((e, i) => (
                    <tr key={i}>
                      <td>{when(e.at)}</td>
                      <td>
                        <code>{e.action}</code>
                      </td>
                      <td>{e.targetType}</td>
                      <td>{e.actor ?? ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="muted">Nothing yet.</p>
          )}
        </div>
      ))}
      {workspaces.length > 10 ? <p className="muted">Activity is shown for the newest 10 workspaces.</p> : null}
    </>
  );
}
