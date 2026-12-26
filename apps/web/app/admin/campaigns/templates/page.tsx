import { ADMIN_PAGE_SIZE, listEmails } from "@livingbudget/core";
import { when } from "@/lib/admin";
import { listDetail, listState, type AdminListParams } from "@/lib/admin-list";
import { BulkForm, ListNotes, ListPages, ListTools, RowArchive, RowCheck, SortHead } from "../../clean-up";
import { adminPage } from "../../gate";
import { newEmailAction } from "../actions";
import { CampaignFrame } from "../frame";

export default async function Templates({ searchParams }: { searchParams: Promise<AdminListParams> }) {
  const params = await searchParams;
  const state = listState("templates", params);
  const g = await adminPage("/admin/campaigns/templates", searchParams, null, listDetail(state));
  if ("signIn" in g) return g.signIn;
  const all = await listEmails(g.ctx, { kind: "template", search: state.q, archived: state.show === "archived" });
  if (state.sort === "name") all.sort((x, y) => x.name.localeCompare(y.name) * (state.dir === "asc" ? 1 : -1));
  if (state.sort === "time") all.sort((x, y) => (x.updatedAt.getTime() - y.updatedAt.getTime()) * (state.dir === "asc" ? 1 : -1));
  const rows = all.slice((state.page - 1) * ADMIN_PAGE_SIZE, state.page * ADMIN_PAGE_SIZE);
  const head = { kind: "templates", state } as const;
  return (
    <CampaignFrame
      title="Templates"
      tab="/admin/campaigns/templates"
      action={
        <form action={newEmailAction.bind(null, "letter", "template", undefined)}>
          <button type="submit">New template</button>
        </form>
      }
    >
      <ListNotes {...head} params={params} />
      <p>A template is a layout you use again. Make one here, or press Save as template while you write any email.</p>
      <ListTools {...head} label="Find by name or subject" />
      <ListPages {...head} total={all.length} shown={rows.length} noun={["template", "templates"]} />
      {rows.length ? (
        <BulkForm {...head} canDelete>
          <div className="admin-table">
            <table>
              <thead>
                <tr>
                  <th aria-label="Select" />
                  <SortHead {...head} sort="name">
                    Template
                  </SortHead>
                  <SortHead {...head} sort="time" first="desc">
                    Changed
                  </SortHead>
                  <th aria-label="Archive" />
                </tr>
              </thead>
              <tbody>
                {rows.map((t) => (
                  <tr key={t.id}>
                    <RowCheck id={t.id} label={t.name} />
                    <td>
                      <a href={`/admin/campaigns/${t.id}`}>{t.name}</a>
                    </td>
                    <td>{when(t.updatedAt)}</td>
                    <RowArchive id={t.id} label={t.name} archived={Boolean(t.archivedAt)} />
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </BulkForm>
      ) : null}
    </CampaignFrame>
  );
}
