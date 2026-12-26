import { redirect } from "next/navigation";
import { audienceCounts, checkEmail, getEmail, renderEmail, segments } from "@livingbudget/core";
import { centralInput } from "@/lib/central-time";
import { appUrl } from "@/lib/services";
import { adminPage } from "../../../gate";
import { scheduleAction, sendNowAction } from "../../actions";
import { CampaignFrame, count, mailReady } from "../../frame";

// The last look: who gets it, what is wrong with it, and send now or later.
export default async function SendEmail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ note?: string; error?: string }> }) {
  const { id } = await params;
  const g = await adminPage(`/admin/campaigns/${id}/send`, searchParams);
  if ("signIn" in g) return g.signIn;
  const e = await getEmail(g.ctx, id).catch(() => null);
  if (!e || e.kind !== "campaign" || e.status !== "draft" || e.archivedAt) redirect(e ? `/admin/campaigns/${e.id}` : "/admin/campaigns");
  const [n, segs] = await Promise.all([audienceCounts(g.ctx, e.segmentId), segments(g.ctx)]);
  const checks = checkEmail(e, appUrl());
  const stop = checks.some((c) => c.level === "stop") || !mailReady();
  const people = count(n.subscribed, "person", "people");
  const out = n.unconfirmed + n.unsubscribed + n.bounced + n.complaint;
  const html = renderEmail(e, { appUrl: appUrl(), name: "Dana", unsubscribeUrl: "#" }).html;
  const day = new Date(Date.now() + 86_400_000);
  return (
    <CampaignFrame title="Review and send" tab="/admin/campaigns" query={await searchParams}>
      <div className="card">
        <dl className="admin-facts">
          <dt>To</dt>
          <dd>
            {segs.find((s) => s.id === e.segmentId)?.name ?? "Everyone"}: <strong>{people}</strong>
            {out ? ` (${out} more left out: ${[n.unconfirmed ? `${n.unconfirmed} not confirmed` : "", n.unsubscribed ? `${n.unsubscribed} unsubscribed` : "", n.bounced + n.complaint ? `${n.bounced + n.complaint} bounced or complained` : ""].filter(Boolean).join(", ")})` : ""}
          </dd>
          <dt>Subject</dt>
          <dd>
            {e.subject || "None yet"}
            {e.subjectB ? ` (half get "${e.subjectB}")` : ""}
          </dd>
        </dl>
        {checks.length ? (
          <ul className="ce-checks">
            {checks.map((c) => (
              <li key={c.message} className={c.level === "stop" ? "bad" : undefined}>
                {c.message}
              </li>
            ))}
          </ul>
        ) : null}
        {stop ? null : (
          <div className="ce-actions" style={{ alignItems: "end", gap: "16px 32px" }}>
            {n.subscribed ? (
              <form action={sendNowAction.bind(null, e.id)}>
                <button type="submit">Send now to {people}</button>
              </form>
            ) : (
              <p style={{ margin: 0 }}>Nobody would get this right now, so it can only be scheduled.</p>
            )}
            <form className="row" action={scheduleAction.bind(null, e.id)}>
              <label>
                Or pick a time (Central)
                <input type="datetime-local" name="at" required defaultValue={`${centralInput(day).slice(0, 10)}T09:00`} />
              </label>
              <button type="submit" className="plain">
                Schedule it
              </button>
            </form>
          </div>
        )}
        <p style={{ margin: "12px 0 0" }}>
          <a href={`/admin/campaigns/${e.id}`}>Keep editing</a>
        </p>
      </div>
      <iframe className="ce-shot" title="The email" sandbox="" srcDoc={`<body style="margin:0;padding:20px">${html}</body>`} />
    </CampaignFrame>
  );
}
