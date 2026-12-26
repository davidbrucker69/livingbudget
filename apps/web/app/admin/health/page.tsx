import { adminPage } from "../gate";
import type { AdminSignInQuery } from "../sign-in";
import { adminHealth } from "@livingbudget/core";
import { requireAdmin, when } from "@/lib/admin";
import { plaid } from "@/lib/services";
import { AdminNav } from "../nav";

export default async function AdminHealthPage({ searchParams }: { searchParams: Promise<AdminSignInQuery> }) {
  const g = await adminPage("/admin/health", searchParams);
  if ("signIn" in g) return g.signIn;
  const a = g.ctx;
  const h = await adminHealth(a, 30);
  const mailOn = Boolean(process.env.SENDGRID_API_KEY && process.env.MAIL_FROM);
  const stripeOn = Boolean(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_WEBHOOK_SECRET);
  const plaidOn = Boolean(plaid());
  return (
    <>
      <h1>System health</h1>
      <AdminNav current="/admin/health" />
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
      <h2>Cron runs</h2>
      <p className="muted">The host calls the checkups cron about every 15 minutes. Runs older than 30 days are trimmed.</p>
      {h.cron.length ? (
        <div className="admin-table">
          <table>
            <thead>
              <tr>
                <th>Started</th>
                <th>Took</th>
                <th>Result</th>
                <th>Counts</th>
                <th>Error</th>
              </tr>
            </thead>
            <tbody>
              {h.cron.map((c, i) => (
                <tr key={i}>
                  <td>{when(c.startedAt)}</td>
                  <td>{((c.finishedAt.getTime() - c.startedAt.getTime()) / 1000).toFixed(1)} s</td>
                  <td>{c.outcome === "ok" ? "OK" : "Failed"}</td>
                  <td>
                    {Object.entries(c.counts)
                      .map(([k, v]) => `${k} ${v}`)
                      .join(", ")}
                  </td>
                  <td>{c.error ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p>No runs recorded yet. Runs are recorded from this release on.</p>
      )}
    </>
  );
}
