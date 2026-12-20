type Row = Record<string, unknown>;
import { addBusinessBudget } from "./actions";

export function BusinessHome({ tenant, budgets, entities }: { tenant: string; budgets: readonly Row[]; entities: readonly Row[] }) {
  const year = new Date().getFullYear();
  return (
    <>
      <h2>Plans</h2>
      {budgets.length === 0 ? <p className="muted">No plan yet. Start one below, then load your books.</p> : null}
      {budgets.map((b) => (
        <div className="card" key={b.id as string}>
          <a href={`/app/${tenant}/plan/${b.id}`}>{b.name as string}</a> <span className="muted">{b.entity as string}</span>
        </div>
      ))}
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
