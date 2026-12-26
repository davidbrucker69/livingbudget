import { ADMIN_PAGE_SIZE, audienceCounts, segments } from "@livingbudget/core";
import { listDetail, listState, type AdminListParams } from "@/lib/admin-list";
import { BulkForm, ListNotes, ListPages, ListTools, RowCheck, SortHead } from "../../clean-up";
import { adminPage } from "../../gate";
import { CampaignFrame } from "../frame";

export default async function Segments({ searchParams }: { searchParams: Promise<AdminListParams> }) {
  const params = await searchParams;
  const state = listState("segments", params);
  const g = await adminPage("/admin/campaigns/segments", searchParams, null, listDetail(state));
  if ("signIn" in g) return g.signIn;
  const all = (await segments(g.ctx)).filter((s) => s.name.toLowerCase().includes(state.q.toLowerCase()));
  if (state.sort === "name" && state.dir === "desc") all.reverse();
  const page = all.slice((state.page - 1) * ADMIN_PAGE_SIZE, state.page * ADMIN_PAGE_SIZE);
  const rows = await Promise.all(page.map(async (s) => ({ s, n: (await audienceCounts(g.ctx, s.id)).subscribed })));
  const head = { kind: "segments", state } as const;
  return (
    <CampaignFrame
      title="Segments"
      tab="/admin/campaigns/segments"
      action={
        <a className="btn-open-budget" href="/admin/campaigns/segments/new">
          New segment
        </a>
      }
    >
      <ListNotes {...head} params={params} />
      <p>A segment is a group picked by rules, such as people on a free plan who joined this month. It stays up to date by itself.</p>
      <ListTools {...head} label="Find by name" />
      <ListPages {...head} total={all.length} shown={rows.length} noun={["segment", "segments"]} />
      {rows.length ? (
        <BulkForm {...head} canArchive={false} canDelete>
          <div className="admin-table">
            <table>
              <thead>
                <tr>
                  <th aria-label="Select" />
                  <SortHead {...head} sort="name">
                    Segment
                  </SortHead>
                  <th className="num">People who would get an email</th>
                  <th>Used by</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ s, n }) => (
                  <tr key={s.id}>
                    <RowCheck id={s.id} label={s.name} />
                    <td>
                      <a href={`/admin/campaigns/segments/${s.id}`}>{s.name}</a>
                    </td>
                    <td className="num">{n}</td>
                    <td className="muted">{s.inUse ? "An unsent email or automation" : "Nothing right now"}</td>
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
