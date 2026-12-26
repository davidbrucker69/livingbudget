import { ADMIN_PAGE_SIZE, audience, audienceCounts, audienceTags, type MemberStatus } from "@livingbudget/core";
import { when } from "@/lib/admin";
import { listDetail, listHref, listState, type AdminListParams } from "@/lib/admin-list";
import { appUrl } from "@/lib/services";
import { BulkForm, ListNotes, ListPages, ListTools, RowCheck, SortHead } from "../../clean-up";
import { adminPage } from "../../gate";
import { addPeopleAction, audienceAction } from "../actions";
import { ConfirmButton } from "../confirm-button";
import { CampaignFrame } from "../frame";

const STATUS: Record<MemberStatus, string> = { subscribed: "Gets news", unconfirmed: "Not confirmed", unsubscribed: "Unsubscribed", bounced: "Bounced", complaint: "Reported as spam" };
/** A search for "tag:beta" lists everyone with that tag. */
const TAG = /^tag:\s*(.+)$/i;

export default async function Audience({ searchParams }: { searchParams: Promise<AdminListParams> }) {
  const params = await searchParams;
  const state = listState("audience", params);
  const g = await adminPage("/admin/campaigns/audience", searchParams, null, listDetail(state));
  if ("signIn" in g) return g.signIn;
  const a = g.ctx;
  const tag = TAG.exec(state.q)?.[1] ?? null;
  const [{ people, total }, counts, tags] = await Promise.all([
    audience(a, { search: tag ? null : state.q, tag, status: state.show, sort: state.sort, desc: state.dir === "desc", limit: ADMIN_PAGE_SIZE, offset: (state.page - 1) * ADMIN_PAGE_SIZE }),
    audienceCounts(a),
    audienceTags(a),
  ]);
  const head = { kind: "audience", state } as const;
  return (
    <CampaignFrame
      title="Audience"
      tab="/admin/campaigns/audience"
      action={
        <a href="/admin/campaigns/audience/export" download>
          Download the list
        </a>
      }
    >
      <ListNotes {...head} params={params} />
      <p>
        <strong>{counts.subscribed.toLocaleString("en-US")}</strong> {counts.subscribed === 1 ? "person gets" : "people get"} news emails. That is everyone with an account and a confirmed email, plus people who joined at{" "}
        <a href="/news">{appUrl().replace(/^https?:\/\//, "")}/news</a>, less anyone who unsubscribed.
      </p>
      <details className="card ce-people">
        <summary>Add people</summary>
        <div className="ce-cards" style={{ marginTop: 16 }}>
          <form className="stack" action={addPeopleAction}>
            <strong>One person</strong>
            <label>
              Email
              <input name="email" type="email" required maxLength={254} />
            </label>
            <label>
              Name (optional)
              <input name="name" maxLength={120} />
            </label>
            <Agree tags={tags} />
            <button type="submit">Add</button>
          </form>
          <form className="stack" action={addPeopleAction}>
            <strong>A list</strong>
            <label>
              Excel or CSV file, up to 5,000 people
              <input name="file" type="file" accept=".csv,.xlsx,.txt,text/csv" />
            </label>
            <label>
              Or paste, one person on each line: email, name
              <textarea name="paste" />
            </label>
            <Agree tags={tags} />
            <button type="submit">Add the list</button>
          </form>
        </div>
      </details>
      <ListTools {...head} label="Email or name, or tag:name" placeholder="name@example.com" />
      {tags.length ? (
        <p>
          Tags:{" "}
          {tags.map((t) => (
            <a key={t.tag} className="ce-tag" href={listHref("audience", state, { q: `tag:${t.tag}`, page: 1 })}>
              {t.tag} ({t.people})
            </a>
          ))}
        </p>
      ) : null}
      <ListPages {...head} total={total} shown={people.length} noun={["person", "people"]} />
      {people.length ? (
        <BulkForm
          {...head}
          action={audienceAction}
          canArchive={false}
          canDelete
          more={
            <>
              <input name="tag" list="ce-tags" placeholder="Tag" aria-label="Tag" maxLength={40} size={12} />
              <button type="submit" className="plain" name="do" value="tag">
                Add tag
              </button>
              <button type="submit" className="plain" name="do" value="untag">
                Take off tag
              </button>
              <ConfirmButton name="do" value="unsubscribe" label="Unsubscribe" ask="Press again: only they can rejoin" />
            </>
          }
        >
          <datalist id="ce-tags">
            {tags.map((t) => (
              <option key={t.tag} value={t.tag} />
            ))}
          </datalist>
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
                  <th>Status</th>
                  <th>Tags</th>
                  <SortHead {...head} sort="joined" first="desc">
                    Joined
                  </SortHead>
                </tr>
              </thead>
              <tbody>
                {people.map((p) => (
                  <tr key={p.id}>
                    <RowCheck id={p.id} label={p.email} />
                    <td>
                      {p.kind === "account" ? <a href={`/admin/users/${p.id}`}>{p.email}</a> : p.email}
                      <div className="muted">{p.kind === "account" ? "Has an account" : "News list"}</div>
                    </td>
                    <td>{p.name ?? ""}</td>
                    <td>
                      <span className={`ce-badge ${p.status === "subscribed" ? "is-go" : p.status === "unconfirmed" ? "is-wait" : "is-stop"}`}>{STATUS[p.status]}</span>
                    </td>
                    <td>
                      {p.tags.map((t) => (
                        <span key={t} className="ce-tag">
                          {t}
                        </span>
                      ))}
                    </td>
                    <td>{when(p.joinedAt)}</td>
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

function Agree({ tags }: { tags: { tag: string }[] }) {
  return (
    <>
      <label>
        Tag them (optional)
        <input name="tag" maxLength={40} placeholder={tags[0]?.tag ?? "home show"} />
      </label>
      <label className="check">
        <input type="checkbox" name="agreed" required />
        These people asked for news from Living Budget
      </label>
    </>
  );
}
