import type { Metadata } from "next";
import { budgetMonths, listCheckups, loadBudget, monthsOfHistory, myWhys, personalVsActual } from "@livingbudget/core";
import { monthLabel } from "@livingbudget/engine";
import { changePlan, checkup, decide } from "../../actions";
import { ErrorNote, StatusNote } from "@/lib/error";
import { usd } from "@/lib/money";
import { VERSION_REASON } from "@/lib/labels";
import { CheckupReports, DownloadLinks } from "@/lib/downloads";
import { ScheduleCard } from "@/lib/schedule-card";
import { inTenant, todayIn } from "@/lib/server";
import { WhyList } from "@/lib/why-list";

export const metadata: Metadata = { title: "Monthly budget | Living Budget" };

type Search = { error?: string; note?: string; month?: string };

export default async function BudgetPage({ params, searchParams }: { params: Promise<{ tenant: string; id: string }>; searchParams: Promise<Search> }) {
  const { tenant, id } = await params;
  const q = await searchParams;
  const data = await inTenant(tenant, async (tx, c) => {
    const budget = await loadBudget(tx, id, "personal");
    const months = budgetMonths(budget);
    const [t] = await tx`SELECT timezone FROM tenants`;
    const now = todayIn(t!.timezone as string).slice(0, 7);
    const month = q.month && months.includes(q.month) ? q.month : months.includes(now) ? now : months[0]!;
    return {
      caller: c,
      timezone: t!.timezone as string,
      checkups: await listCheckups(tx, id),
      budget,
      months,
      month,
      vs: await personalVsActual(tx, c, id, month),
      whys: await myWhys(tx, c),
      history: await monthsOfHistory(tx, `${now}-01`),
      proposals: await tx`SELECT id, title, rule_text, from_cents, to_cents, kind FROM proposals WHERE budget_id = ${id} AND status = 'open' ORDER BY key`,
      held: await tx`SELECT count(*)::int AS n FROM budget_months WHERE budget_id = ${id} AND needs_review`,
      schedule: (await tx`SELECT live_on, frequency, run_day FROM review_settings WHERE budget_id = ${id}`)[0],
      versions: await tx`SELECT version_no, reason, to_char(effective_on, 'YYYY-MM') AS eff, created_at FROM budget_versions WHERE budget_id = ${id} ORDER BY version_no DESC LIMIT 10`,
    };
  });
  const path = `/app/${tenant}/budget/${id}`;
  const canEdit = ["owner", "co_owner", "editor"].includes(data.caller.role);
  return (
    <>
      <h1>
        {data.budget.name}
        {data.budget.name.includes(String(data.budget.budgetYear)) ? null : <span className="muted"> {data.budget.budgetYear}</span>}
      </h1>
      <ErrorNote error={q.error} />
      <StatusNote note={q.note} />
      {data.held[0]!.n > 0 ? <p className="note">Some months you changed by hand were left as they are. Check them when you can.</p> : null}

      <WhyList whys={data.whys} />

      <form className="row" method="get">
        <label>
          Month
          <select name="month" defaultValue={data.month}>
            {data.months.map((m) => (
              <option key={m} value={m}>
                {monthLabel(m)}
              </option>
            ))}
          </select>
        </label>
        <button className="plain" type="submit">
          Show
        </button>
      </form>

      <h2>{monthLabel(data.month)}: plan against actual</h2>
      <div className="card">
        <table>
          <thead>
            <tr>
              <th>Category</th>
              <th className="num">Plan</th>
              <th className="num">Actual</th>
              <th className="num hide">Difference</th>
            </tr>
          </thead>
          <tbody>
            {data.vs.rows.map((r) => (
              <tr key={r.categoryId}>
                <td>{r.name}</td>
                <td className="num">{usd(r.plannedCents)}</td>
                <td className="num">{usd(r.actualCents)}</td>
                <td className={`num hide ${r.differenceCents < 0n ? "bad" : "good"}`}>{usd(r.differenceCents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="muted">Compared with version {data.vs.versionNo ?? "none"}, the plan in force that month.</p>
      </div>

      {canEdit ? (
        <>
          <h2>Checkup</h2>
          {data.history < 2 ? (
            <div className="card">
              <strong>Your plan is a first guess, and that is fine.</strong>
              <p>
                A checkup needs two full months of real spending. You have {data.history === 0 ? "none" : "one"} so far. Until then, look here once a week: compare plan and actual above, and change any amount that turned out wrong.
              </p>
              <p style={{ margin: 0 }}>
                <a href={`/app/${tenant}/import`}>Import a bank file</a> · <a href={`/app/${tenant}/banks`}>Link a bank</a>
              </p>
            </div>
          ) : null}
          {data.caller.features.has("scheduled_reviews") ? <ScheduleCard tenant={tenant} budget={id} back={`/app/${tenant}/budget/${id}`} settings={data.schedule} /> : null}
          <form action={checkup.bind(null, tenant, id)}>
            <button type="submit">Run a checkup now</button>
          </form>
          {data.proposals.length === 0 ? <p className="muted">No open proposals.</p> : null}
          {data.proposals.map((p) => (
            <div className="card" key={p.id as string}>
              <strong>{p.title as string}</strong>
              <p>{p.rule_text as string}</p>
              {p.to_cents !== null ? (
                <p>
                  {usd(p.from_cents as bigint)} to {usd(p.to_cents as bigint)} a month
                </p>
              ) : null}
              <form className="row" action={decide.bind(null, tenant, id)}>
                <input type="hidden" name="proposal" value={p.id as string} />
                {p.to_cents !== null ? (
                  <>
                    <button type="submit" name="how" value="accept">
                      Accept
                    </button>
                    <label>
                      Or your amount ($ per month)
                      <input name="amount" inputMode="decimal" placeholder="0.00" />
                    </label>
                    <button className="plain" type="submit" name="how" value="edit">
                      Accept my amount
                    </button>
                  </>
                ) : null}
                <button className="plain" type="submit" name="how" value="decline">
                  {p.to_cents === null ? "Dismiss" : "Decline"}
                </button>
              </form>
            </div>
          ))}

          <h2>Change a plan</h2>
          <form className="row" action={changePlan.bind(null, tenant, id)}>
            <label>
              Category
              <select name="category">
                {data.vs.rows.map((r) => (
                  <option key={r.categoryId} value={r.categoryId}>
                    {r.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              From
              <select name="month" defaultValue={data.month}>
                {data.months.map((m) => (
                  <option key={m} value={m}>
                    {monthLabel(m)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Amount ($ per month)
              <input name="amount" inputMode="decimal" required placeholder="0.00" />
            </label>
            <button type="submit">Save</button>
          </form>
        </>
      ) : null}

      <h2>Checkup reports</h2>
      <CheckupReports tenant={tenant} checkups={data.checkups} timezone={data.timezone} />

      <h2>Download</h2>
      <p className="muted">The plan for every month of the year, plan against actual, and every checkup change.</p>
      <DownloadLinks
        href={`${path}/export`}
        csv={[
          { table: "budget", label: "Plan by month" },
          { table: "actual", label: "Plan vs actual" },
          { table: "checkups", label: "Checkup changes" },
        ]}
      />
      <p>
        <a href={`/app/${tenant}/transactions`}>Transactions</a> can be downloaded from their page.
      </p>

      <h2>Versions</h2>
      <table>
        <tbody>
          {data.versions.map((v) => (
            <tr key={String(v.version_no)}>
              <td>Version {String(v.version_no)}</td>
              <td>{VERSION_REASON[v.reason as string] ?? (v.reason as string)}</td>
              <td className="muted">from {monthLabel(v.eff as string)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        <a href={`/app/${tenant}`}>Back</a> · <a href={`${path}?month=${data.month}`}>Refresh</a>
      </p>
    </>
  );
}
