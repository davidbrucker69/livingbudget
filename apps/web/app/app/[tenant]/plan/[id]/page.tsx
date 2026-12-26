import type { Metadata } from "next";
import { businessNumbers, businessTotals, listCheckups, loadBudget } from "@livingbudget/core";
import { monthLabel } from "@livingbudget/engine";
import { businessCheckup, businessDecide } from "../../actions";
import { ErrorNote, StatusNote } from "@/lib/error";
import { usd } from "@/lib/money";
import { VERSION_REASON } from "@/lib/labels";
import { CheckupReports, DownloadLinks } from "@/lib/downloads";
import { ScheduleCard } from "@/lib/schedule-card";
import { inTenant } from "@/lib/server";

export const metadata: Metadata = { title: "Business plan | Living Budget" };

export default async function PlanPage({ params, searchParams }: { params: Promise<{ tenant: string; id: string }>; searchParams: Promise<{ error?: string; note?: string }> }) {
  const { tenant, id } = await params;
  const q = await searchParams;
  const data = await inTenant(tenant, async (tx, c) => ({
    caller: c,
    budget: await loadBudget(tx, id, "business"),
    timezone: (await tx`SELECT timezone FROM tenants`)[0]!.timezone as string,
    checkups: await listCheckups(tx, id),
    numbers: await businessNumbers(tx, id),
    divisions: await tx`SELECT name, forecast_sales_cents FROM budget_divisions WHERE budget_id = ${id} AND active ORDER BY position, id`,
    inputs: (await tx`SELECT pricing_adjustment_cents FROM business_budget_inputs WHERE budget_id = ${id}`)[0],
    lines: await tx`SELECT l.id, l.name, l.kind, l.amount_cents, string_agg(a.name, ', ' ORDER BY a.name) AS accounts
      FROM budget_overhead_lines l LEFT JOIN budget_account_maps m ON m.target_id = l.id AND m.active LEFT JOIN ledger_accounts a ON a.id = m.account_id
      WHERE l.budget_id = ${id} AND l.active GROUP BY l.id ORDER BY l.position, l.name`,
    review: (await tx`SELECT to_char(books_through, 'YYYY-MM') AS through, summary FROM reviews WHERE budget_id = ${id} ORDER BY run_at DESC LIMIT 1`)[0],
    proposals: await tx`SELECT id, title, rule_text, from_cents, to_cents FROM proposals WHERE budget_id = ${id} AND status = 'open' ORDER BY kind DESC, key`,
    schedule: (await tx`SELECT live_on, frequency, run_day FROM review_settings WHERE budget_id = ${id}`)[0],
    versions: await tx`SELECT version_no, reason, to_char(effective_on, 'YYYY-MM') AS eff FROM budget_versions WHERE budget_id = ${id} ORDER BY version_no DESC LIMIT 10`,
  }));
  const sales = data.divisions.reduce((t, d) => t + ((d.forecast_sales_cents as bigint | null) ?? 0n), 0n) + ((data.inputs?.pricing_adjustment_cents as bigint | null) ?? 0n);
  const overhead = data.lines.reduce((t, l) => t + (l.amount_cents as bigint), 0n);
  const canEdit = ["owner", "co_owner", "editor"].includes(data.caller.role);
  // A plan from the guided setup knows its job costs and crew, so its profit can be shown.
  const totals = data.numbers ? businessTotals(data.numbers) : null;
  return (
    <>
      <h1>{data.budget.name}</h1>
      <ErrorNote error={q.error} />
      <StatusNote note={q.note} />

      <h2>Sales for the year</h2>
      <div className="card">
        <table>
          <tbody>
            {data.divisions.map((d, i) => (
              <tr key={i}>
                <td>{d.name as string}</td>
                <td className="num">{usd((d.forecast_sales_cents as bigint | null) ?? 0n)}</td>
              </tr>
            ))}
            <tr>
              <th>Total</th>
              <th className="num">{usd(sales)}</th>
            </tr>
          </tbody>
        </table>
      </div>

      <h2>Overhead for the year</h2>
      <div className="card">
        {data.lines.length === 0 ? <p className="muted">No overhead lines yet. Load your books and run a checkup: accounts not in the plan are proposed as lines.</p> : null}
        <table>
          <tbody>
            {data.lines.map((l) => (
              <tr key={l.id as string}>
                <td>
                  {l.name as string}
                  {l.accounts ? <div className="muted">From {l.accounts as string}</div> : null}
                </td>
                <td className="num">{usd(l.amount_cents as bigint)}</td>
              </tr>
            ))}
            {data.lines.length ? (
              <tr>
                <th>Total</th>
                <th className="num">{usd(overhead)}</th>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      {totals ? (
        <>
          <h2>Profit for the year</h2>
          <div className="card">
            <table>
              <tbody>
                {(
                  [
                    ["Sales", totals.salesCents],
                    ["Job costs", -totals.jobCostsCents],
                    ["Payroll", -totals.crewCents],
                    ["Overhead", -totals.overheadCents],
                    ["Your pay", -totals.ownerCents],
                  ] as const
                ).map(([name, v]) => (
                  <tr key={name}>
                    <td>{name}</td>
                    <td className="num">{usd(v)}</td>
                  </tr>
                ))}
                <tr>
                  <th>Profit{totals.marginPercent ? ` (${totals.marginPercent}% of sales)` : ""}</th>
                  <th className="num">{usd(totals.profitCents)}</th>
                </tr>
              </tbody>
            </table>
            <p className="muted">
              Before income taxes and debt payments. See when the money moves in your <a href={`/app/${tenant}/forecast`}>cash forecast</a>.
            </p>
          </div>
        </>
      ) : null}

      {canEdit ? (
        <>
          <h2>Checkup</h2>
          {data.review?.through ? <p className="muted">Last checkup read the books through {monthLabel(data.review.through as string)}.</p> : null}
          {data.review?.summary ? <p className="muted">{data.review.summary as string}</p> : null}
          {data.caller.features.has("scheduled_reviews") ? <ScheduleCard tenant={tenant} budget={id} back={`/app/${tenant}/plan/${id}`} settings={data.schedule} /> : null}
          <form action={businessCheckup.bind(null, tenant, id)}>
            <button type="submit">Run a checkup now</button>
          </form>
          {data.proposals.length === 0 ? <p className="muted">No open proposals.</p> : null}
          {data.proposals.map((p) => (
            <div className="card" key={p.id as string}>
              <strong>{p.title as string}</strong>
              <p>{p.rule_text as string}</p>
              <p>
                {usd(p.from_cents as bigint)} to {usd(p.to_cents as bigint)} for the year
              </p>
              <form className="row" action={businessDecide.bind(null, tenant, id)}>
                <input type="hidden" name="proposal" value={p.id as string} />
                <button type="submit" name="how" value="accept">
                  Accept
                </button>
                <label>
                  Or your amount ($ per year)
                  <input name="amount" inputMode="decimal" placeholder="0.00" />
                </label>
                <button className="plain" type="submit" name="how" value="edit">
                  Accept my amount
                </button>
                <button className="plain" type="submit" name="how" value="decline">
                  Decline
                </button>
              </form>
            </div>
          ))}
        </>
      ) : null}

      <h2>Checkup reports</h2>
      <CheckupReports tenant={tenant} checkups={data.checkups} timezone={data.timezone} />

      <h2>Download</h2>
      <p className="muted">Sales, overhead, your books by month, and every checkup change.</p>
      <DownloadLinks
        href={`/app/${tenant}/plan/${id}/export`}
        csv={[
          { table: "sales", label: "Sales" },
          { table: "overhead", label: "Overhead" },
          { table: "books", label: "Books by month" },
          { table: "checkups", label: "Checkup changes" },
        ]}
      />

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
        <a href={`/app/${tenant}`}>Back</a> · <a href={`/app/${tenant}/books`}>Load your books</a>
      </p>
    </>
  );
}
