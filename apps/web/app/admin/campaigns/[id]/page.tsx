import { notFound } from "next/navigation";
import { LbError, audienceCounts, automation, emailReport, getEmail, renderEmail, segments, type AdminCtx, type Email } from "@livingbudget/core";
import { when } from "@/lib/admin";
import { appUrl } from "@/lib/services";
import { adminPage } from "../../gate";
import { moveEmailAction, newEmailAction, unopenedAction } from "../actions";
import { Editor } from "../editor";
import { CampaignFrame, count, mailReady, percent } from "../frame";
import { StatusBadge } from "../status";

async function find(a: AdminCtx, id: string): Promise<Email> {
  try {
    return await getEmail(a, id);
  } catch (e) {
    if (e instanceof LbError) notFound();
    throw e;
  }
}

// A draft opens in the editor. One that is scheduled, going out or sent shows how it is doing.
export default async function CampaignPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ note?: string; error?: string }> }) {
  const { id } = await params;
  const g = await adminPage(`/admin/campaigns/${id}`, searchParams);
  if ("signIn" in g) return g.signIn;
  const a = g.ctx;
  const e = await find(a, id);
  const query = await searchParams;
  if (e.status !== "draft" || e.archivedAt) return <Report a={a} e={e} query={query} />;

  const segs = e.kind === "campaign" ? await segments(a) : [];
  const counts = await Promise.all(segs.map(async (s) => ({ id: s.id, name: s.name, people: (await audienceCounts(a, s.id)).subscribed })));
  const everyone = (await audienceCounts(a)).subscribed;
  const auto = e.automationId ? await automation(a, e.automationId) : null;
  const first = auto?.steps[0]?.id === e.id;
  return (
    <CampaignFrame title={{ campaign: "Write the email", step: "Write the email", template: "Edit the template" }[e.kind]} tab={{ campaign: "/admin/campaigns", step: "/admin/campaigns/automations", template: "/admin/campaigns/templates" }[e.kind]} query={query}>
      {auto ? (
        <p>
          Part of <a href={`/admin/campaigns/automations/${auto.id}`}>{auto.name}</a>
          {auto.isOn ? ", which is on. Changes are used from the next one sent." : ", which is off."}
        </p>
      ) : null}
      {e.kind === "template" ? (
        <form action={newEmailAction.bind(null, e.id, "campaign", undefined)} style={{ marginBottom: 8 }}>
          <button type="submit">New email from this template</button>
        </form>
      ) : null}
      <Editor
        id={e.id}
        kind={e.kind}
        initial={{ name: e.name, subject: e.subject, subjectB: e.subjectB, preview: e.preview, why: e.why, blocks: e.blocks, segmentId: e.segmentId, delayDays: e.delayDays }}
        segments={counts}
        everyone={everyone}
        delayAfter={first ? "after it starts for them" : "after the email before it"}
        appUrl={appUrl()}
        canSend={mailReady()}
      />
    </CampaignFrame>
  );
}

function Move({ id, move, label, plain = true }: { id: string; move: string; label: string; plain?: boolean }) {
  return (
    <form action={moveEmailAction.bind(null, id, move)}>
      <button type="submit" className={plain ? "plain" : undefined}>
        {label}
      </button>
    </form>
  );
}

async function Report({ a, e, query }: { a: AdminCtx; e: Email; query: { note?: string; error?: string } }) {
  const [r, segs] = await Promise.all([emailReport(a, e.key), segments(a)]);
  const t = r.total;
  const to = e.sentTo ?? segs.find((s) => s.id === e.segmentId)?.name ?? "Everyone";
  const reach = e.status === "scheduled" ? (await audienceCounts(a, e.segmentId)).subscribed : 0;
  const html = renderEmail(e, { appUrl: appUrl(), name: "Dana", unsubscribeUrl: "#" }).html;
  const delivery = Boolean(process.env.SENDGRID_EVENT_KEY);
  return (
    <CampaignFrame title={e.name} tab="/admin/campaigns" query={query}>
      <p>
        <StatusBadge status={e.status} /> {e.archivedAt ? "Archived. " : ""}
        {e.status === "scheduled"
          ? `Goes out ${when(e.scheduledAt)} to ${to}. That is ${count(reach, "person", "people")} as of now.`
          : e.status === "sending"
            ? `Going out to ${to}. ${count(t.waiting, "person", "people")} still to go, a batch every 15 minutes.`
            : e.status === "paused"
              ? `Paused with ${count(t.waiting, "person", "people")} still to go.`
              : e.status === "sent"
                ? `Finished ${when(e.finishedAt)}. Went to ${to}.`
                : ""}
      </p>
      <div className="ce-actions" style={{ marginBottom: 16 }}>
        {e.status === "scheduled" ? <Move id={e.id} move="unschedule" label="Stop and edit" plain={false} /> : null}
        {e.status === "sending" ? <Move id={e.id} move="pause" label="Pause" plain={false} /> : null}
        {e.status === "paused" ? <Move id={e.id} move="resume" label="Keep sending" plain={false} /> : null}
        {e.status === "paused" ? <Move id={e.id} move="stop" label="Stop for good" /> : null}
        {e.status === "sent" && t.sent > t.opened ? (
          <form action={unopenedAction.bind(null, e.id)}>
            <button type="submit">Write to people who did not open it</button>
          </form>
        ) : null}
        <form action={newEmailAction.bind(null, e.id, "campaign", undefined)}>
          <button type="submit" className="plain">
            Make a copy
          </button>
        </form>
      </div>
      {e.status === "scheduled" || (e.archivedAt && e.status === "draft") ? null : (
        <>
          <div className="admin-stats">
            <Stat label="Sent" value={String(t.sent)} sub={t.failed || t.unclear ? `${t.failed} refused, ${t.unclear} not sure` : undefined} />
            {delivery ? <Stat label="Delivered" value={percent(t.delivered, t.sent)} sub={`${t.bounced} bounced`} /> : null}
            <Stat label="Opened" value={percent(t.opened, t.sent)} sub={count(t.opened, "person", "people")} />
            <Stat label="Clicked" value={percent(t.clicked, t.sent)} sub={count(t.clicked, "person", "people")} />
            <Stat label="Unsubscribed" value={String(t.unsubscribed)} sub={delivery ? count(t.complained, "spam report", "spam reports") : undefined} />
          </div>
          <p className="muted">
            Opens are a rough guide: some mail apps load pictures by themselves, and some never do. Clicks are surer.
            {delivery ? "" : " Deliveries, bounces and spam reports show here once SendGrid's event webhook is set up."}
          </p>
          {e.subjectB ? (
            <>
              <h2>The two subjects</h2>
              <div className="admin-table">
                <table>
                  <thead>
                    <tr>
                      <th>Subject</th>
                      <th className="num">Sent</th>
                      <th className="num">Opened</th>
                      <th className="num">Clicked</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.variants.map((v) => (
                      <tr key={v.variant}>
                        <td>{v.variant === "b" ? e.subjectB : e.subject}</td>
                        <td className="num">{v.results.sent}</td>
                        <td className="num">{percent(v.results.opened, v.results.sent)}</td>
                        <td className="num">{percent(v.results.clicked, v.results.sent)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : null}
          {r.links.length ? (
            <>
              <h2>Links</h2>
              <div className="admin-table">
                <table>
                  <thead>
                    <tr>
                      <th>Link</th>
                      <th className="num">People</th>
                      <th className="num">Clicks</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.links.map((l) => (
                      <tr key={l.url}>
                        <td style={{ overflowWrap: "anywhere" }}>{l.url}</td>
                        <td className="num">{l.people}</td>
                        <td className="num">{l.clicks}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : null}
          {r.people.length ? (
            <details>
              <summary>Who got it{r.people.length >= 200 ? ", the 200 most active" : ""}</summary>
              <div className="admin-table">
                <table>
                  <thead>
                    <tr>
                      <th>Email</th>
                      <th>What happened</th>
                      <th className="num">Opens</th>
                      <th className="num">Clicks</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.people.map((p, i) => (
                      <tr key={i}>
                        <td>{p.email}</td>
                        <td>{p.complained ? "Reported as spam" : p.bounced ? "Bounced" : p.unsubscribed ? "Unsubscribed" : { sent: "Sent", queued: "Waiting", failed: "Refused", claimed: "Not sure it went out" }[p.status]}</td>
                        <td className="num">{p.opens}</td>
                        <td className="num">{p.clicks}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          ) : null}
        </>
      )}
      <h2>The email</h2>
      <p className="ce-line">
        <strong>{e.subject}</strong>
        <span className="muted">{e.preview}</span>
      </p>
      <iframe className="ce-shot" title="The email" sandbox="" srcDoc={`<body style="margin:0;padding:20px">${html}</body>`} />
    </CampaignFrame>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="card admin-stat">
      <div className="muted">{label}</div>
      <div className="admin-stat-value">{value}</div>
      {sub ? <div className="muted">{sub}</div> : null}
    </div>
  );
}
