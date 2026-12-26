import { adminPage } from "./gate";
import type { AdminSignInQuery } from "./sign-in";
import { adminHealth, adminOverview } from "@livingbudget/core";
import { requireAdmin, when } from "@/lib/admin";
import { AdminNav } from "./nav";

// A cron run counts as late after 30 minutes; the host calls it every 15.
const LATE_MS = 30 * 60_000;

export default async function AdminHome({ searchParams }: { searchParams: Promise<AdminSignInQuery> }) {
  const g = await adminPage("/admin", searchParams);
  if ("signIn" in g) return g.signIn;
  const a = g.ctx;
  const [o, h] = await Promise.all([adminOverview(a), adminHealth(a, 1)]);
  const lastCron = h.cron[0] ?? null;
  const cronLate = !lastCron || Date.now() - lastCron.finishedAt.getTime() > LATE_MS;
  const problems = [
    cronLate ? "The checkups cron has not run in the last 30 minutes." : null,
    lastCron?.outcome === "failed" ? "The last checkups cron run had failures." : null,
    h.mailFailures24h ? `${h.mailFailures24h} email${h.mailFailures24h === 1 ? "" : "s"} failed to send in the last 24 hours.` : null,
    h.checkupsFailed24h ? `${h.checkupsFailed24h} checkup${h.checkupsFailed24h === 1 ? "" : "s"} failed in the last 24 hours.` : null,
    h.banksNeedsRelink ? `${h.banksNeedsRelink} bank link${h.banksNeedsRelink === 1 ? " needs" : "s need"} relinking.` : null,
    o.pastDue ? `${o.pastDue} workspace${o.pastDue === 1 ? " is" : "s are"} past due.` : null,
  ].filter((p): p is string => Boolean(p));
  return (
    <>
      <h1>Admin</h1>
      <AdminNav current="/admin" />
      <form className="admin-search card" action="/admin/users">
        <label>
          Find a person by email or name
          <input name="q" type="search" placeholder="name@example.com" />
        </label>
        <button type="submit">Find</button>
      </form>
      <div className="card">
        <h2>Needs a look</h2>
        {problems.length ? (
          <ul>
            {problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        ) : (
          <p>Nothing right now.</p>
        )}
        <p className="muted">
          Last cron run: {when(lastCron?.finishedAt)}. <a href="/admin/health">System health</a>
        </p>
      </div>
      <div className="admin-stats">
        <Stat label="People" value={o.users} sub={`${o.users7d} in 7 days, ${o.users30d} in 30 days`} />
        <Stat label="Personal workspaces" value={o.personalWorkspaces} />
        <Stat label="Business workspaces" value={o.businessWorkspaces} />
        <Stat label="Paid Personal" value={o.paidPersonal} />
        <Stat label="Paid Business" value={o.paidBusiness + o.paidMulti} sub={`${o.paidMulti} Multi-Entity`} />
        <Stat label="WordPress Pro" value={o.pluginPro} />
        <Stat label="Past due" value={o.pastDue} />
        <Stat label="With a bank linked" value={o.bankLinked} />
      </div>
    </>
  );
}

function Stat({ label, value, sub }: { label: string; value: number; sub?: string }) {
  return (
    <div className="card admin-stat">
      <div className="muted">{label}</div>
      <div className="admin-stat-value">{value.toLocaleString("en-US")}</div>
      {sub ? <div className="muted">{sub}</div> : null}
    </div>
  );
}
