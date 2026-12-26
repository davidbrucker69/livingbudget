import { adminPeople } from "@livingbudget/core";
import { when } from "@/lib/admin";
import { listDetail, listQuery, listState, type AdminListParams } from "@/lib/admin-list";
import { BulkForm, ListNotes, ListPages, ListTools, RowArchive, RowCheck, SortHead } from "../clean-up";
import { adminPage } from "../gate";
import { AdminNav } from "../nav";

export default async function AdminUsers({ searchParams }: { searchParams: Promise<AdminListParams> }) {
  const params = await searchParams;
  const state = listState("people", params);
  const g = await adminPage("/admin/users", searchParams, null, listDetail(state));
  if ("signIn" in g) return g.signIn;
  const { rows, total } = await adminPeople(g.ctx, listQuery(state));
  const head = { kind: "people", state } as const;
  return (
    <>
      <h1>People</h1>
      <AdminNav current="/admin/users" />
      <ListNotes {...head} params={params} />
      <ListTools {...head} label="Email or name" placeholder="name@example.com" />
      <ListPages {...head} total={total} shown={rows.length} noun={["person", "people"]} />
      {rows.length ? (
        <BulkForm {...head} canDelete>
          <div className="admin-table">
            <table>
              <thead>
                <tr>
                  <th aria-label="Select" />
                  <SortHead {...head} sort="email">
                    Email
                  </SortHead>
                  <SortHead {...head} sort="name">
                    Name
                  </SortHead>
                  <SortHead {...head} sort="created" first="desc">
                    Signed up
                  </SortHead>
                  <SortHead {...head} sort="last_sign_in" first="desc">
                    Last sign in
                  </SortHead>
                  <SortHead {...head} sort="workspaces" first="desc" num>
                    Workspaces
                  </SortHead>
                  <th aria-label="Archive" />
                </tr>
              </thead>
              <tbody>
                {rows.map((u) => (
                  <tr key={u.id}>
                    <RowCheck id={u.id} label={u.email} />
                    <td>
                      <a href={`/admin/users/${u.id}`}>{u.email}</a>
                      {u.archived ? <span className="muted"> (archived)</span> : null}
                      {u.emailConfirmedAt ? null : <div className="muted">Email not confirmed</div>}
                    </td>
                    <td>{u.name ?? ""}</td>
                    <td>{when(u.createdAt)}</td>
                    <td>{when(u.lastSignIn)}</td>
                    <td className="num">{u.workspaces}</td>
                    <RowArchive id={u.id} label={u.email} archived={u.archived} />
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </BulkForm>
      ) : null}
      <p className="muted">Archive only hides a person from this list. Their account keeps working.</p>
    </>
  );
}
