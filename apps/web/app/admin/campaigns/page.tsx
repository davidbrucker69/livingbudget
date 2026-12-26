import { adminPage } from "../gate";
import type { AdminSignInQuery } from "../sign-in";
import { CAMPAIGNS, campaignCounts, campaignMail } from "@livingbudget/core";
import { ErrorNote } from "@/lib/error";
import { requireAdmin } from "@/lib/admin";
import { appUrl, mailer } from "@/lib/services";
import { campaignSendAction, campaignTestAction } from "../actions";
import { AdminNav } from "../nav";

// News emails to people with an account. Nothing goes out by itself: an admin sends a test,
// then types SEND.
export default async function AdminCampaigns({ searchParams }: { searchParams: Promise<{ error?: string; note?: string }> }) {
  const q = await searchParams;
  const g = await adminPage("/admin/campaigns", searchParams);
  if ("signIn" in g) return g.signIn;
  const a = g.ctx;
  const rows = [];
  for (const c of CAMPAIGNS) rows.push({ c, n: await campaignCounts(a, c.key) });
  const live = mailer().live && Boolean(process.env.LB_SEAL_KEY);
  return (
    <>
      <h1>Campaign emails</h1>
      <AdminNav current="/admin/campaigns" />
      <ErrorNote error={q.error} />
      {q.note ? <p className="note">{q.note.slice(0, 300)}</p> : null}
      <p>
        These go to people with an account and a confirmed email who have not unsubscribed. Nobody gets the same email twice. People who only asked for a Budget Checkup report are never
        included. Nothing goes out until you send it.
      </p>
      {live ? null : <p className="muted">Email or unsubscribe links are not set up on this server, so nothing can be sent.</p>}
      {rows.map(({ c, n }) => (
        <div className="card" key={c.key}>
          <h2>{c.subject}</h2>
          <p className="muted">Planned for {c.planned}. You send it by hand.{c.audience ? ` ${c.audience}` : ""}</p>
          <dl className="admin-facts">
            <dt>Waiting to get it</dt>
            <dd>{n.waiting}</dd>
            <dt>Sent</dt>
            <dd>{n.sent}</dd>
            <dt>Did not go out</dt>
            <dd>{n.failed ? `${n.failed} (they are tried again on the next send)` : 0}</dd>
            {n.unclear ? (
              <>
                <dt>Not sure</dt>
                <dd>{n.unclear} (not tried again, so no one gets two)</dd>
              </>
            ) : null}
            <dt>Unsubscribed</dt>
            <dd>{n.optedOut}</dd>
            <dt>Email not confirmed</dt>
            <dd>{n.unconfirmed} (left out)</dd>
          </dl>
          {live ? (
            <>
              <details>
                <summary>Read the email</summary>
                <pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", font: "inherit" }}>{campaignMail(c, { userId: a.userId, email: "", name: null }, appUrl()).text}</pre>
              </details>
              <form action={campaignTestAction.bind(null, c.key)} style={{ margin: "12px 0" }}>
                <button type="submit" className="plain">
                  Send me a test
                </button>
              </form>
              {n.waiting ? (
                <form className="stack" action={campaignSendAction.bind(null, c.key)}>
                  <label>
                    Type SEND to send it to {n.waiting} {n.waiting === 1 ? "person" : "people"}
                    <input name="confirm" autoComplete="off" required pattern="[Ss][Ee][Nn][Dd]" />
                  </label>
                  <button type="submit">Send the email</button>
                </form>
              ) : (
                <p>No one is waiting for this email.</p>
              )}
            </>
          ) : null}
        </div>
      ))}
    </>
  );
}
