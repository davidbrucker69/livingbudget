import { adminHealth, adminHealthLog } from "@livingbudget/core";
import { when } from "@/lib/admin";
import { listDetail, listQuery, listState, type AdminListParams } from "@/lib/admin-list";
import { plaid } from "@/lib/services";
import { BulkForm, ListNotes, ListPages, ListTools, RowArchive, RowCheck, SortHead } from "../clean-up";
import { adminPage } from "../gate";
import { AdminNav } from "../nav";

export default async function AdminHealthPage({ searchParams }: { searchParams: Promise<AdminListParams> }) {
  const params = await searchParams;
  const state = listState("health", params);
  const g = await adminPage("/admin/health", searchParams, null, listDetail(state));
  if ("signIn" in g) return g.signIn;
  const a = g.ctx;
  const [h, log] = await Promise.all([adminHealth(a, 1), adminHealthLog(a, listQuery(state))]);
  const head = { kind: "health", state } as const;
  const mailOn = Boolean(process.env.SENDGRID_API_KEY && process.env.MAIL_FROM);
  const stripeOn = Boolean(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_WEBHOOK_SECRET);
  const plaidOn = Boolean(plaid());
  return (
    <>
      <h1>System health</h1>
      <AdminNav current="/admin/health" />
      <ListNotes {...head} params={params} />
      <div className="admin-stats">
        <div className="card">
          <h2>Stripe webhooks</h2>
          <p>{stripeOn ? "Set up." : "Not set up on this server."}</p>
          <p>Last event: {when(h.stripeLastEventAt)}</p>
          <p>Events in 24 hours: {h.stripeEvents24h}</p>
        </div>
        <div className="card">
          <h2>Email</h2>
          <p>{mailOn ? "Set up." : "Not set up on this server, so nothing is sent."}</p>
          <p>Failed sends in 24 hours: {h.mailFailures24h}</p>
          <p>
            Last failure: {when(h.mailLastFailureAt)}
            {h.mailLastError ? ` (${h.mailLastError})` : ""}
          </p>
        </div>
        <div className="card">
          <h2>Checkups</h2>
          <p>Budgets with scheduled checkups on: {h.scheduledOn}</p>
          <p>Checkups in 24 hours: {h.checkups24h}</p>
          <p>Failed in 24 hours: {h.checkupsFailed24h}</p>
        </div>
        <div className="card">
          <h2>Bank links</h2>
          <p>{plaidOn ? "Plaid is set up." : "Plaid is not set up on this server."}</p>
          <p>
            Active: {h.banksActive}. Need relinking: {h.banksNeedsRelink}. With a sync error: {h.banksWithError}.
          </p>
          <p>Oldest sync: {when(h.banksOldestSyncAt)}</p>
        </div>
      </div>
      <h2>Cron runs and failed emails</h2>
      <p className="muted">
        The host calls the checkups cron about every 15 minutes. Archive a problem once you have dealt with it. Everything here is removed on its own after 30 days.
      </p>
      <ListTools {...head} label="Error message" />
      <ListPages {...head} total={log.total} shown={log.rows.length} noun={["entry", "entries"]} />
      {log.rows.length ? (
        <BulkForm {...head}>
          <div className="admin-table">
            <table>
              <thead>
                <tr>
                  <th aria-label="Select" />
                  <SortHead {...head} sort="at" first="asc">
                    When
                  </SortHead>
                  <th>What</th>
                  <th>Took</th>
                  <th>Result</th>
                  <th>Counts</th>
                  <th>Error</th>
                  <th aria-label="Archive" />
                </tr>
              </thead>
              <tbody>
                {log.rows.map((e) => {
                  const what = e.kind === "cron" ? "Cron run" : "Email";
                  const label = `${what}, ${when(e.at)}`;
                  return (
                    <tr key={e.id}>
                      <RowCheck id={e.id} label={label} />
                      <td>{when(e.at)}</td>
                      <td>{what}</td>
                      <td>{e.seconds === null ? "" : `${e.seconds.toFixed(1)} s`}</td>
                      <td className={e.ok ? undefined : "bad"}>{e.ok ? "OK" : "Failed"}</td>
                      <td>
                        {Object.entries(e.counts)
                          .map(([k, v]) => `${k} ${v}`)
                          .join(", ")}
                      </td>
                      <td>{e.error ?? ""}</td>
                      <RowArchive id={e.id} label={label} archived={e.archived} />
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </BulkForm>
      ) : null}
    </>
  );
}
