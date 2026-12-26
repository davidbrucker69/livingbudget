import type { AdminSignInQuery } from "./sign-in";
import { adminHealth, adminIncome, adminOverview } from "@livingbudget/core";
import { when } from "@/lib/admin";
import { ErrorNote } from "@/lib/error";
import { stripe } from "@/lib/services";
import { Dials } from "../components/dials";
import { adminPage } from "./gate";
import { incomeDials } from "./income-cards";
import { AdminNav } from "./nav";

// A cron run counts as late after 30 minutes; the host calls it every 15.
const LATE_MS = 30 * 60_000;

export default async function AdminHome({ searchParams }: { searchParams: Promise<AdminSignInQuery & { open?: string | string[] }> }) {
  const g = await adminPage("/admin", searchParams);
  if ("signIn" in g) return g.signIn;
  const a = g.ctx;
  const params = await searchParams;
  const [o, h, income] = await Promise.all([adminOverview(a), adminHealth(a, 1), adminIncome(a)]);
  const dials = incomeDials(income);
  const open = dials.find((d) => d.id === params.open)?.id ?? "income";
  const incomeLate = !income.updatedAt || Date.now() - income.updatedAt.getTime() > 2 * LATE_MS;
  const lastCron = h.cron[0] ?? null;
  const cronLate = !lastCron || Date.now() - lastCron.finishedAt.getTime() > LATE_MS;
  const problems = [
    stripe() && (income.error || (incomeLate && !cronLate)) ? `The income numbers have not updated since ${when(income.updatedAt)}${income.error ? `: ${income.error}` : ""}.` : null,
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
      <ErrorNote error={params.error} />
      <div className="dials-title">
        <h2>Income</h2>
        <span className="muted">{income.updatedAt ? `Updated ${when(income.updatedAt)}` : "Not read from Stripe yet"}</span>
      </div>
      <Dials key={open} dials={dials} start={open} />
      <div className="dials-foot">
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
        <form className="admin-search card" action="/admin/users">
          <label>
            Find a person by email or name
            <input name="q" type="search" placeholder="name@example.com" />
          </label>
          <button type="submit">Find</button>
        </form>
      </div>
      <div className="admin-stats">
        <Stat label="People" value={o.users} sub={`${o.users7d} in 7 days, ${o.users30d} in 30 days`} />
        <Stat label="Personal workspaces" value={o.personalWorkspaces} />
        <Stat label="Business workspaces" value={o.businessWorkspaces} />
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
