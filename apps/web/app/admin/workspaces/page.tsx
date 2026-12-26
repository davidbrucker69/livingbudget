import { adminWorkspaceList } from "@livingbudget/core";
import { listDetail, listQuery, listState, type AdminListParams } from "@/lib/admin-list";
import { BulkForm, ListNotes, ListPages, ListTools } from "../clean-up";
import { adminPage } from "../gate";
import { AdminNav } from "../nav";
import { WorkspaceTable } from "../workspace-table";

export default async function AdminWorkspaces({ searchParams }: { searchParams: Promise<AdminListParams> }) {
  const params = await searchParams;
  const state = listState("workspaces", params);
  const g = await adminPage("/admin/workspaces", searchParams, null, listDetail(state));
  if ("signIn" in g) return g.signIn;
  const { rows, total } = await adminWorkspaceList(g.ctx, listQuery(state));
  const head = { kind: "workspaces", state } as const;
  return (
    <>
      <h1>Workspaces and billing</h1>
      <AdminNav current="/admin/workspaces" />
      <ListNotes {...head} params={params} />
      <ListTools {...head} label="Workspace name or a member's email" />
      <ListPages {...head} total={total} shown={rows.length} noun={["workspace", "workspaces"]} />
      {rows.length ? (
        <BulkForm {...head} canDelete>
          <WorkspaceTable rows={rows} list={state} />
        </BulkForm>
      ) : null}
      <p className="muted">
        Archive only hides a workspace from this list, and paid ones always stay. Billing comes from Stripe&apos;s webhooks; card details stay at Stripe.
      </p>
    </>
  );
}
