import { notFound } from "next/navigation";
import { LbError, TRIGGERS, allResults, automation, checkEmail, noResults, segments, triggerText } from "@livingbudget/core";
import { when } from "@/lib/admin";
import { appUrl } from "@/lib/services";
import { adminPage } from "../../../gate";
import { newEmailAction, removeStepAction, switchAutomationAction } from "../../actions";
import { CampaignFrame, percent } from "../../frame";
import { OnBadge } from "../../status";
import { ConfirmButton } from "../../confirm-button";
import { AutomationForm } from "../form";

export default async function AutomationPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ note?: string; error?: string }> }) {
  const { id } = await params;
  const g = await adminPage(`/admin/campaigns/automations/${id}`, searchParams);
  if ("signIn" in g) return g.signIn;
  const a = g.ctx;
  const w = await automation(a, id).catch((e) => {
    if (e instanceof LbError) notFound();
    throw e;
  });
  const [segs, results] = await Promise.all([segments(a), allResults(a)]);
  return (
    <CampaignFrame title={w.name} tab="/admin/campaigns/automations" query={await searchParams}>
      <div className="ce-actions" style={{ marginBottom: 16 }}>
        <OnBadge on={w.isOn} />
        <span>{w.isOn ? `Taking in people since ${when(w.activatedAt)}.` : "Nothing goes out while it is off."}</span>
        {w.archivedAt ? null : (
          <form action={switchAutomationAction.bind(null, w.id, !w.isOn)}>
            <button type="submit" className={w.isOn ? "plain" : undefined}>
              {w.isOn ? "Turn off" : "Turn on"}
            </button>
          </form>
        )}
      </div>
      <h2>{triggerText(w)}</h2>
      <ol className="ce-steps">
        {w.steps.map((s, i) => {
          const r = results.get(s.key) ?? noResults();
          const stop = checkEmail(s, appUrl()).find((c) => c.level === "stop");
          return (
            <li key={s.id} className="card">
              <div className="muted">{s.delayDays ? `${s.delayDays} ${s.delayDays === 1 ? "day" : "days"} ${i ? "after that" : "later"}` : i ? "Right after that" : "Right away"}</div>
              <h3 style={{ margin: "4px 0" }}>
                <a href={`/admin/campaigns/${s.id}`}>{s.subject || s.name}</a>
              </h3>
              {stop ? <p className="bad">Not ready: {stop.message}</p> : null}
              <div className="ce-actions">
                <span className="muted">
                  {r.sent ? `${r.sent} sent, ${percent(r.opened, r.sent)} opened, ${percent(r.clicked, r.sent)} clicked, ${r.unsubscribed} unsubscribed` : "None sent yet"}
                </span>
                {w.isOn || r.sent ? null : (
                  <form action={removeStepAction.bind(null, w.id, s.id)}>
                    <ConfirmButton label="Remove" ask="Press again to remove it for good" name="do" value="remove" />
                  </form>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      {w.isOn || w.archivedAt ? null : (
        <form action={newEmailAction.bind(null, "letter", "step", w.id)}>
          <button type="submit" className="plain">
            {w.steps.length ? "Add another email" : "Add the first email"}
          </button>
        </form>
      )}
      <h2>Settings</h2>
      <div className="card">
        {w.isOn ? <p>Turn it off to change these.</p> : null}
        <AutomationForm key={String(w.isOn)} id={w.id} name={w.name} trigger={w.trigger} value={w.triggerValue ?? ""} segmentId={w.segmentId ?? ""} triggers={TRIGGERS} segments={segs} off={w.isOn || Boolean(w.archivedAt)} />
      </div>
    </CampaignFrame>
  );
}
