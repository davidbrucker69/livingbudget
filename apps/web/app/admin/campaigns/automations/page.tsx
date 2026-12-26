import { ADMIN_PAGE_SIZE, AUTOMATION_STARTERS, TRIGGERS, allResults, automations, segments, triggerText } from "@livingbudget/core";
import { listDetail, listState, type AdminListParams } from "@/lib/admin-list";
import { BulkForm, ListNotes, ListPages, ListTools, RowArchive, RowCheck, SortHead } from "../../clean-up";
import { adminPage } from "../../gate";
import { starterAutomationAction } from "../actions";
import { CampaignFrame } from "../frame";
import { OnBadge } from "../status";
import { AutomationForm } from "./form";

export default async function Automations({ searchParams }: { searchParams: Promise<AdminListParams> }) {
  const params = await searchParams;
  const state = listState("automations", params);
  const g = await adminPage("/admin/campaigns/automations", searchParams, null, listDetail(state));
  if ("signIn" in g) return g.signIn;
  const [found, results, segs] = await Promise.all([automations(g.ctx, state.show === "archived"), allResults(g.ctx), segments(g.ctx)]);
  const all = found.filter((w) => w.name.toLowerCase().includes(state.q.toLowerCase()) && (state.show !== "on" || w.isOn));
  if (state.sort === "name") all.sort((x, y) => x.name.localeCompare(y.name) * (state.dir === "asc" ? 1 : -1));
  const rows = all.slice((state.page - 1) * ADMIN_PAGE_SIZE, state.page * ADMIN_PAGE_SIZE);
  const head = { kind: "automations", state } as const;
  return (
    <CampaignFrame title="Automations" tab="/admin/campaigns/automations">
      <ListNotes {...head} params={params} />
      <p>An automation sends a short series by itself when someone does something, such as opening an account. Each one is off until you turn it on.</p>
      <ListTools {...head} label="Find by name" />
      <ListPages {...head} total={all.length} shown={rows.length} noun={["automation", "automations"]} />
      {rows.length ? (
        <BulkForm {...head} canDelete>
          <div className="admin-table">
            <table>
              <thead>
                <tr>
                  <th aria-label="Select" />
                  <SortHead {...head} sort="name">
                    Automation
                  </SortHead>
                  <th>Status</th>
                  <th className="num">Emails</th>
                  <th className="num">Sent</th>
                  <th aria-label="Archive" />
                </tr>
              </thead>
              <tbody>
                {rows.map((w) => (
                  <tr key={w.id}>
                    <RowCheck id={w.id} label={w.name} />
                    <td>
                      <a href={`/admin/campaigns/automations/${w.id}`}>{w.name}</a>
                      <div className="muted">{triggerText(w)}</div>
                    </td>
                    <td>
                      <OnBadge on={w.isOn} />
                    </td>
                    <td className="num">{w.steps.length}</td>
                    <td className="num">{w.steps.reduce((n, s) => n + (results.get(s.key)?.sent ?? 0), 0)}</td>
                    <RowArchive id={w.id} label={w.name} archived={Boolean(w.archivedAt)} off={w.isOn ? " " : undefined} />
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </BulkForm>
      ) : null}
      <h2>Add a ready-made one</h2>
      <div className="ce-cards">
        {AUTOMATION_STARTERS.map((s) => (
          <div className="card" key={s.id}>
            <h3>{s.name}</h3>
            <p className="muted">{s.about}</p>
            <form action={starterAutomationAction.bind(null, s.id)}>
              <button type="submit" className="plain" aria-label={`Add ${s.name}`}>
                Add it, turned off
              </button>
            </form>
          </div>
        ))}
      </div>
      <h2>Or make your own</h2>
      <div className="card">
        <AutomationForm id={null} name="" trigger="account" value="" segmentId="" triggers={TRIGGERS} segments={segs} />
      </div>
    </CampaignFrame>
  );
}
