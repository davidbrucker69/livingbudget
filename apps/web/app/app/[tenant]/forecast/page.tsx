import { canEditBudget, forecastView } from "@livingbudget/core";
import { monthLabel } from "@livingbudget/engine";
import { dropChange, saveCash, saveChange } from "../debt-actions";
import { longDate, monthName, shortDate } from "@/lib/dates";
import { ErrorNote } from "@/lib/error";
import { dollarsToCents, usd } from "@/lib/money";
import { inTenant, todayIn } from "@/lib/server";

const dollars = (c: bigint) => `${c / 100n}.${(c % 100n).toString().padStart(2, "0")}`;

export default async function ForecastPage({ params, searchParams }: { params: Promise<{ tenant: string }>; searchParams: Promise<{ error?: string; note?: string; extra?: string }> }) {
  const { tenant } = await params;
  const q = await searchParams;
  const typed = typeof q.extra === "string" ? dollarsToCents(q.extra) : null;
  const trying = typed !== null && typed >= 0n && typed <= 1_000_000_00n ? { extraCents: typed } : {};
  const data = await inTenant(tenant, async (tx, c) => {
    const [t] = await tx`SELECT timezone FROM tenants`;
    const today = todayIn(t!.timezone as string);
    return { today, edit: canEditBudget(c), v: await forecastView(tx, c, today, c.features.has("payoff_forecast") ? trying : {}) };
  });
  const { v } = data;
  const last = v.plan.at(-1)!;
  const lastAsIs = v.asIs.at(-1);
  const firstShort = v.plan.find((m) => m.short);
  const debts = v.plan[0]!.debtLeftCents > 0n;
  const hasChanges = v.plan.some((m) => m.changesCents !== 0n);

  return (
    <>
      <h1>{v.full ? "Your next 12 months" : "This month and next"}</h1>
      <ErrorNote error={q.error} />
      {q.note ? <p className="note">{q.note.slice(0, 200)}</p> : null}
      <p className="muted">An estimate from your plan, bills, paydays, debts, goals and the changes you list below. Real life will move it. Update it as you go.</p>

      {!v.budgetId || !v.hasIncome ? (
        <p className="note">
          The forecast needs a budget with pay in it. <a href={`/app/${tenant}/setup`}>Set up your plan</a>
        </p>
      ) : (
        <>
          {v.cash ? null : <p className="note">Add the cash you have today, so the forecast starts in the right place. For now it starts at $0.00.</p>}
          {v.usualMoreCents > 0n ? (
            <p className="note">This counts on your lowest month every month, so it is the careful version. A usual month brings {usd(v.usualMoreCents)} more.</p>
          ) : null}
          {firstShort && v.cash ? (
            <p className="note">
              Cash could run short around <strong>{longDate(firstShort.short!.on)}</strong>
              {firstShort.short!.because ? `, when ${firstShort.short!.because} is due` : ", from everyday spending"}. {firstShort.partial ? "That is soon, so hold off on anything that can wait, and keep home, lights, food and the way to work first." : "You can see it coming: move a due date, trim a little before then, or hold off on extra payments that month."}
            </p>
          ) : v.cash ? (
            <p className="note">{v.full ? "Cash stays above zero every month of this forecast." : `Cash lasts through the end of ${monthName(last.month)}.`}</p>
          ) : null}

          <div className="card">
            <h2>Month by month</h2>
            <div className="table-scroll">
              <table className="forecast" role="table">
                <thead role="rowgroup">
                  <tr role="row">
                    <th role="columnheader">Month</th>
                    <th className="num" role="columnheader">Coming in</th>
                    <th className="num" role="columnheader">Bills</th>
                    <th className="num" role="columnheader">Spending</th>
                    {debts ? <th className="num" role="columnheader">Debt payments</th> : null}
                    <th className="num" role="columnheader">Savings</th>
                    {hasChanges ? <th className="num" role="columnheader">Changes</th> : null}
                    <th className="num" role="columnheader">Cash at end</th>
                    <th className="num" role="columnheader">Lowest</th>
                    {debts ? <th className="num" role="columnheader">Debt left</th> : null}
                  </tr>
                </thead>
                <tbody role="rowgroup">
                  {v.plan.map((m) => (
                    <tr key={m.month} role="row">
                      <td className="month" role="cell">
                        {monthLabel(m.month)}
                        {m.partial ? <span className="muted"> (rest of)</span> : null}
                      </td>
                      <td className="num" role="cell" data-label="Coming in">{usd(m.incomeCents)}</td>
                      <td className="num" role="cell" data-label="Bills">{usd(m.billsCents)}</td>
                      <td className="num" role="cell" data-label="Spending">{usd(m.spendingCents)}</td>
                      {debts ? <td className="num" role="cell" data-label="Debt payments">{usd(m.debtCents)}</td> : null}
                      <td className="num" role="cell" data-label="Savings">{usd(m.savingsCents)}</td>
                      {hasChanges ? <td className="num" role="cell" data-label="Changes">{usd(m.changesCents)}</td> : null}
                      <td className={`num end ${m.endCashCents < 0n ? "bad" : ""}`} role="cell" data-label="Cash at end">{usd(m.endCashCents)}</td>
                      <td className={`num ${m.lowCents < 0n ? "bad" : "muted"}`} role="cell" data-label="Lowest">
                        {usd(m.lowCents)}
                        <br />
                        <span className="muted">{shortDate(m.lowOn)}</span>
                      </td>
                      {debts ? <td className="num" role="cell" data-label="Debt left">{usd(m.debtLeftCents)}</td> : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {v.full && lastAsIs ? (
          <div className="card">
            <h2>If you stay with the plan, or if nothing changes</h2>
            <table>
              <thead>
                <tr>
                  <th>By the end of {monthName(last.month)}</th>
                  <th className="num">With the plan</th>
                  <th className="num">Nothing changes</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Put into savings</td>
                  <td className="num">{usd(last.savedCents)}</td>
                  <td className="num">{usd(lastAsIs.savedCents)}</td>
                </tr>
                {debts ? (
                  <tr>
                    <td>Debt left</td>
                    <td className="num">{usd(last.debtLeftCents)}</td>
                    <td className="num">{usd(lastAsIs.debtLeftCents)}</td>
                  </tr>
                ) : null}
                <tr>
                  <td>Cash on hand</td>
                  <td className="num">{usd(last.endCashCents)}</td>
                  <td className="num">{usd(lastAsIs.endCashCents)}</td>
                </tr>
              </tbody>
            </table>
            <p className="muted">&quot;Nothing changes&quot; means the same bills and spending, only required debt payments, and nothing put into savings.</p>
            {debts ? (
              <form className="row" method="get">
                <label>
                  Try an extra debt payment each month
                  <input name="extra" inputMode="decimal" defaultValue={dollars(v.extraCents)} style={{ width: 130 }} />
                </label>
                <button type="submit" className="plain">
                  Try it
                </button>
                {v.payoffMonth ? <span className="muted">Debt free in {monthName(v.payoffMonth)}.</span> : null}
              </form>
            ) : null}
            {debts ? (
              <p className="muted">
                Trying an amount saves nothing. To keep one, save it on <a href={`/app/${tenant}/debts`}>Debts</a>.
              </p>
            ) : null}
          </div>
          ) : (
            <p className="note">
              The Personal plan shows the next 12 months, with your debts and savings beside what happens if nothing changes. <a href={`/app/${tenant}/billing`}>See plans</a>
            </p>
          )}
        </>
      )}

      <div className="card">
        <h2>Cash you have today</h2>
        {v.cash ? (
          <p>
            <strong>{usd(v.cash.amountCents)}</strong> <span className="muted">as of {longDate(v.cash.on)}</span>
          </p>
        ) : null}
        {data.edit ? (
          <form className="row" action={saveCash.bind(null, tenant)}>
            <label>
              Amount
              <input name="cash" required inputMode="decimal" placeholder="850.00" style={{ width: 130 }} />
            </label>
            <button type="submit">Update cash</button>
          </form>
        ) : null}
      </div>

      <div className="card">
        <h2>Changes ahead</h2>
        <p className="muted">A new baby, a raise, a car paid off, a big trip. Add it with its date and see what it does.</p>
        {v.changes.map((x) => (
          <form key={x.id} className="row" action={dropChange.bind(null, tenant)} style={{ marginBottom: 8, alignItems: "center" }}>
            <input type="hidden" name="id" value={x.id} />
            <span>
              <strong>{x.name}</strong>: {usd(x.amountCents < 0n ? -x.amountCents : x.amountCents)} {x.amountCents < 0n ? "going out" : "coming in"} {x.once ? `on ${longDate(x.startsOn)}` : `every month from ${longDate(x.startsOn)}${x.endsOn ? ` to ${longDate(x.endsOn)}` : ""}`}
            </span>
            {data.edit ? (
              <button type="submit" className="plain" aria-label={`Remove ${x.name}`}>
                Remove
              </button>
            ) : null}
          </form>
        ))}
        {data.edit ? (
          <form className="row" action={saveChange.bind(null, tenant)}>
            <label>
              What is changing?
              <input name="name" required maxLength={60} placeholder="Daycare starts" />
            </label>
            <label>
              Money
              <select name="direction">
                <option value="out">Going out</option>
                <option value="in">Coming in</option>
              </select>
            </label>
            <label>
              Amount
              <input name="amount" required inputMode="decimal" placeholder="600.00" style={{ width: 120 }} />
            </label>
            <label>
              How often
              <select name="once">
                <option value="once">One time</option>
                <option value="monthly">Every month</option>
              </select>
            </label>
            <label>
              On or starting
              <input name="starts" type="date" required min={data.today} />
            </label>
            <label>
              Last date (optional)
              <input name="ends" type="date" />
            </label>
            <button type="submit">Add</button>
          </form>
        ) : null}
      </div>
    </>
  );
}
