import type { setupState } from "@livingbudget/core";
import { addBusinessBudget } from "./actions";

type Row = Record<string, unknown>;

/** `setup` is null for people who cannot run it. */
export function BusinessHome({ tenant, budgets, entities, setup }: { tenant: string; budgets: readonly Row[]; entities: readonly Row[]; setup: Awaited<ReturnType<typeof setupState>> | null }) {
  const year = new Date().getFullYear();
  return (
    <>
      {setup && setup !== "done" ? (
        <div className="card">
          <h2 style={{ marginTop: 0 }}>{setup === "open" ? "Pick up where you left off" : "Set up your plan, step by step"}</h2>
          <p>
            {setup === "open"
              ? "Your answers are saved. Nothing changes in your plan until you finish."
              : "Start with where the business is and what you want. In about 20 minutes you have a plan that pays you, a cash forecast and a payoff plan for any debt."}
          </p>
          <a className="btn-open-budget" href={`/app/${tenant}/setup`}>
            {setup === "open" ? "Continue setup" : "Start setup"}
          </a>
          {budgets.length === 0 ? <p className="muted">Rather do it by hand? Everything you need is below.</p> : null}
        </div>
      ) : null}
      <h2>Plans</h2>
      {budgets.length === 0 ? <p className="muted">No plan yet. Start one below, then load your books.</p> : null}
      {budgets.map((b) => (
        <div className="card" key={b.id as string}>
          <a href={`/app/${tenant}/plan/${b.id}`}>{b.name as string}</a> <span className="muted">{b.entity as string}</span>
        </div>
      ))}
      <p>
        <a href={`/app/${tenant}/forecast`}>Cash forecast</a> · <a href={`/app/${tenant}/debts`}>Debts</a> · <a href={`/app/${tenant}/goals`}>Goals</a>
        {setup === "done" ? (
          <>
            {" "}
            · <a href={`/app/${tenant}/setup`}>Go through setup again</a>
          </>
        ) : null}
      </p>
      <p>
        {entities.length ? (
          <>
            <a href={`/app/${tenant}/books`}>Load your books (profit and loss by month)</a> ·{" "}
          </>
        ) : null}
        <a href={`/app/${tenant}/billing`}>Plan and billing</a> · <a href={`/app/${tenant}/assistants`}>Connected assistants</a> · <a href={`/app/${tenant}/wordpress`}>WordPress</a> · <a href={`/app/${tenant}/alerts`}>Alerts</a> · <a href={`/app/${tenant}/people`}>People</a> · <a href={`/app/${tenant}/settings`}>Account settings</a>
      </p>
      <h2>Start a plan</h2>
      <form className="stack" action={addBusinessBudget.bind(null, tenant)}>
        <label>
          Company
          <input name="company" required maxLength={120} defaultValue={(entities[0]?.name as string | undefined) ?? ""} placeholder="Your company LLC" />
        </label>
        <label>
          Year
          <input name="year" type="number" defaultValue={year} min={2000} max={2200} required />
        </label>
        <p className="muted">Kinds of work and the sales you plan for each this year ($ per year).</p>
        {[0, 1, 2].map((i) => (
          <div className="row" key={i} style={{ display: "flex", gap: 8 }}>
            <input name={`division${i}`} placeholder={i === 0 ? "Install" : "Kind of work"} maxLength={80} aria-label="Kind of work" />
            <input name={`sales${i}`} inputMode="decimal" placeholder="0.00" aria-label="Planned sales ($ per year)" />
          </div>
        ))}
        <button type="submit">Start the plan</button>
      </form>
    </>
  );
}
