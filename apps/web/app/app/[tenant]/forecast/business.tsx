import { businessForecastView, canEditBudget, PAY_DAYS } from "@livingbudget/core";
import { saveBusinessCash } from "../debt-actions";
import { BusinessCashTable } from "@/lib/business-cash-table";
import { longDate, monthName } from "@/lib/dates";
import { ErrorNote } from "@/lib/error";
import { dollarsToCents, usd } from "@/lib/money";
import { inTenant, todayIn } from "@/lib/server";
import { ChangesCard } from "./changes-card";

const dollars = (c: bigint) => `${c / 100n}.${(c % 100n).toString().padStart(2, "0")}`;
const wait = (d: number) => (d === 0 ? "right away" : `in about ${d} days`);

export async function BusinessForecast({ tenant, q }: { tenant: string; q: { error?: string; note?: string; extra?: string; days?: string } }) {
  // Trying another amount or wait shows the result and saves nothing.
  const typed = typeof q.extra === "string" ? dollarsToCents(q.extra) : null;
  const days = PAY_DAYS.find((d) => String(d) === q.days);
  const trying = { ...(typed !== null && typed >= 0n && typed <= 1_000_000_00n ? { extraCents: typed } : {}), ...(days !== undefined ? { customerDays: days } : {}) };
  const data = await inTenant(tenant, async (tx, c) => {
    const [t] = await tx`SELECT timezone FROM tenants`;
    const today = todayIn(t!.timezone as string);
    if (!c.features.has("business_budget")) return null;
    return { today, edit: canEditBudget(c), v: await businessForecastView(tx, c, today, c.features.has("payoff_forecast") ? trying : {}) };
  });
  const home = `/app/${tenant}`;
  if (!data || !data.v.companies.length) {
    return (
      <>
        <h1>Cash forecast</h1>
        <ErrorNote error={q.error} />
        <p className="note">
          {data ? (
            <>
              The forecast needs a plan that knows when your money moves. <a href={`${home}/setup`}>Set up your plan</a>
            </>
          ) : (
            <>
              The cash forecast is part of the Business plan. <a href={`${home}/billing`}>See plans</a>
            </>
          )}
        </p>
        <p>
          <a href={home}>Back</a>
        </p>
      </>
    );
  }
  const { v } = data;
  const last = v.plan.at(-1)!;
  const lastAsIs = v.asIs.at(-1);
  const short = v.plan.find((m) => m.short)?.short;
  const low = v.low!;
  const isTrial = Object.keys(trying).length > 0;

  return (
    <>
      <h1>{v.full ? "Cash for the next 12 months" : "Cash this month and next"}</h1>
      <ErrorNote error={q.error} />
      {q.note ? <p className="note">{q.note.slice(0, 200)}</p> : null}
      <p className="muted">
        An estimate from your plan, when customers pay, payroll, due dates, debts, goals and the changes you list below. Real life will move it. Update your cash as you go.
        {v.companies.length > 1 ? ` It adds up ${v.companies.map((x) => x.company).join(", ")}.` : ""}
      </p>
      {isTrial && v.full ? (
        <p className="note">
          You are trying something out, and nothing is saved. <a href={`${home}/forecast`}>Back to your plan</a>
        </p>
      ) : null}
      {v.cash ? null : <p className="note">Add the cash you have today, so the forecast starts in the right place. For now it starts at $0.00.</p>}
      {short ? (
        <p className="note">
          Cash could run short around <strong>{longDate(short.on)}</strong>
          {short.because ? `, when ${short.because} is due` : ""}. The lowest point is {usd(low.cents)} on {longDate(low.on)}.
          {v.sooner && v.sooner.lowCents > low.cents ? ` If customers paid ${wait(v.sooner.days)}, the lowest point would be ${usd(v.sooner.lowCents)}.` : ""}
        </p>
      ) : (
        <p className="note">
          Cash stays above zero through {monthName(last.month)}. The lowest point is {usd(low.cents)} on {longDate(low.on)}.
        </p>
      )}

      <div className="card">
        <h2>Month by month</h2>
        <BusinessCashTable rows={v.plan} />
      </div>

      {v.full && lastAsIs ? (
        <div className="card">
          <h2>What if</h2>
          <form className="row" method="get">
            {v.timing ? (
              <label>
                Customers pay
                <select name="days" defaultValue={String(v.timing.customerDays)}>
                  {PAY_DAYS.map((d) => (
                    <option key={d} value={d}>
                      {d === 0 ? "Right away" : `In about ${d} days`}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            {v.debts.length ? (
              <label>
                Extra toward debt each month
                <input name="extra" inputMode="decimal" defaultValue={dollars(v.extraCents)} style={{ width: 130 }} />
              </label>
            ) : null}
            {v.timing || v.debts.length ? (
              <button type="submit" className="plain">
                Try it
              </button>
            ) : null}
            {v.payoffMonth ? <span className="muted">Debt free in {monthName(v.payoffMonth)}.</span> : null}
          </form>
          {v.asIs.length && (last.savedCents > 0n || v.extraCents > 0n) ? (
            <table style={{ marginTop: 12 }}>
              <thead>
                <tr>
                  <th>By the end of {monthName(last.month)}</th>
                  <th className="num">With the plan</th>
                  <th className="num">No goals or extra payments</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Put toward goals</td>
                  <td className="num">{usd(last.savedCents)}</td>
                  <td className="num">{usd(lastAsIs.savedCents)}</td>
                </tr>
                {v.debts.length ? (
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
          ) : null}
          <p className="muted">
            To keep a change, <a href={`${home}/setup`}>go through setup again</a>
            {v.debts.length ? (
              <>
                {" "}
                or save an extra payment on <a href={`${home}/debts`}>Debts</a>
              </>
            ) : null}
            .
          </p>
        </div>
      ) : null}

      <div className="card">
        <h2>Where you are today</h2>
        <p>
          {v.cash ? (
            <>
              Cash <strong>{usd(v.cash.amountCents)}</strong> <span className="muted">as of {longDate(v.cash.on)}</span>
            </>
          ) : (
            "No cash entered yet."
          )}
          {v.timing ? (
            <>
              <br />
              Customers owed you {usd(v.timing.receivableCents)} and you owed vendors {usd(v.timing.payableCents)} <span className="muted">as of {longDate(v.timing.owedOn)}</span>
            </>
          ) : null}
        </p>
        {data.edit ? (
          <form className="row" action={saveBusinessCash.bind(null, tenant)}>
            <label>
              Cash in the bank
              <input name="cash" required inputMode="decimal" placeholder="25,000.00" style={{ width: 140 }} />
            </label>
            {v.timing ? (
              <>
                <label>
                  Customers owe you
                  <input name="receivable" required inputMode="decimal" placeholder="0.00" style={{ width: 140 }} />
                </label>
                <label>
                  You owe vendors
                  <input name="payable" required inputMode="decimal" placeholder="0.00" style={{ width: 140 }} />
                </label>
              </>
            ) : null}
            <button type="submit">Update</button>
          </form>
        ) : null}
      </div>
      <ChangesCard tenant={tenant} changes={v.changes} edit={data.edit} today={data.today} intro="A hire, a truck, a bigger space, a big job paid up front. Add it with its date and see what it does to cash." placeholder="New hire starts" />
      <p>
        <a href={home}>Back</a>
      </p>
    </>
  );
}
