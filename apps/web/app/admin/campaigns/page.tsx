import { ADMIN_PAGE_SIZE, allResults, listEmails, noResults, segments, type Email } from "@livingbudget/core";
import { when } from "@/lib/admin";
import { listDetail, listState, type AdminListParams } from "@/lib/admin-list";
import { BulkForm, ListNotes, ListPages, ListTools, RowArchive, RowCheck, SortHead } from "../clean-up";
import { adminPage } from "../gate";
import { CampaignFrame, percent } from "./frame";
import { StatusBadge } from "./status";

const time = (e: Email) => e.scheduledAt && e.status === "scheduled" ? e.scheduledAt : (e.finishedAt ?? e.startedAt ?? e.updatedAt);
const timeText = (e: Email) => ({ draft: "Changed", scheduled: "Goes out", sending: "Started", paused: "Started", sent: "Sent" })[e.status];

// Campaign emails: write one, pick who gets it, send or schedule it, and see how it did.
export default async function AdminCampaigns({ searchParams }: { searchParams: Promise<AdminListParams> }) {
  const params = await searchParams;
  const state = listState("campaigns", params);
  const g = await adminPage("/admin/campaigns", searchParams, null, listDetail(state));
  if ("signIn" in g) return g.signIn;
  const a = g.ctx;
  const [found, results, segs] = await Promise.all([
    listEmails(a, { search: state.q, archived: state.show === "archived", status: ["draft", "scheduled", "sent"].includes(state.show) ? state.show : "" }),
    allResults(a),
    segments(a),
  ]);
  const all = found.map((e) => ({ e, r: results.get(e.key) ?? noResults() }));
  const rate = (n: number, of: number) => (of ? n / of : -1);
  const by: Record<string, (x: (typeof all)[number]) => number | string> = { name: (x) => x.e.name.toLowerCase(), time: (x) => time(x.e).getTime(), sent: (x) => x.r.sent, opened: (x) => rate(x.r.opened, x.r.sent), clicked: (x) => rate(x.r.clicked, x.r.sent) };
  const key = by[state.sort];
  if (key) all.sort((x, y) => (key(x) < key(y) ? -1 : key(x) > key(y) ? 1 : 0) * (state.dir === "asc" ? 1 : -1));
  const rows = all.slice((state.page - 1) * ADMIN_PAGE_SIZE, state.page * ADMIN_PAGE_SIZE);
  const head = { kind: "campaigns", state } as const;
  return (
    <CampaignFrame
      title="Campaign emails"
      tab="/admin/campaigns"
      action={
        <a className="btn-open-budget" href="/admin/campaigns/new">
          New email
        </a>
      }
    >
      <ListNotes {...head} params={params} />
      <ListTools {...head} label="Find by name or subject" />
      <ListPages {...head} total={all.length} shown={rows.length} noun={["email", "emails"]} />
      {rows.length ? (
        <BulkForm {...head} canDelete>
          <div className="admin-table">
            <table>
              <thead>
                <tr>
                  <th aria-label="Select" />
                  <SortHead {...head} sort="name">
                    Email
                  </SortHead>
                  <th>Status</th>
                  <SortHead {...head} sort="time" first="desc">
                    When
                  </SortHead>
                  <SortHead {...head} sort="sent" first="desc" num>
                    Sent
                  </SortHead>
                  <SortHead {...head} sort="opened" first="desc" num>
                    Opened
                  </SortHead>
                  <SortHead {...head} sort="clicked" first="desc" num>
                    Clicked
                  </SortHead>
                  <th aria-label="Archive" />
                </tr>
              </thead>
              <tbody>
                {rows.map(({ e, r }) => (
                  <tr key={e.id}>
                    <RowCheck id={e.id} label={e.name} />
                    <td>
                      <a href={`/admin/campaigns/${e.id}`}>{e.name}</a>
                      <div className="muted">To: {e.sentTo ?? segs.find((s) => s.id === e.segmentId)?.name ?? "Everyone"}</div>
                    </td>
                    <td>
                      <StatusBadge status={e.status} />
                    </td>
                    <td>
                      {timeText(e)} {when(time(e))}
                    </td>
                    <td className="num">{r.sent}</td>
                    <td className="num">{r.sent ? percent(r.opened, r.sent) : ""}</td>
                    <td className="num">{r.sent ? percent(r.clicked, r.sent) : ""}</td>
                    <RowArchive id={e.id} label={e.name} archived={Boolean(e.archivedAt)} off={e.status === "draft" || e.status === "sent" ? undefined : " "} />
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </BulkForm>
      ) : null}
      <p className="muted">Only people who have confirmed their email and not unsubscribed get these, and nobody gets the same email twice. People who only asked for a Budget Checkup report are never included.</p>
    </CampaignFrame>
  );
}
