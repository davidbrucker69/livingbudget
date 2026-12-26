type Row = Record<string, unknown>;
import { addBusinessBudget } from "./actions";

export function BusinessHome({ tenant, budgets, entities, year, error }: { tenant: string; budgets: readonly Row[]; entities: readonly Row[]; year: number; error?: boolean }) {
  const startForm = (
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
        <div className="plan-division" key={i}>
          <label>
            Kind of work
            <input name={`division${i}`} placeholder={i === 0 ? "Install" : "Kind of work"} maxLength={80} />
          </label>
          <label>
            Planned sales ($ per year)
            <input name={`sales${i}`} inputMode="decimal" placeholder="0.00" />
          </label>
        </div>
      ))}
      <button type="submit">Start the plan</button>
    </form>
  );
  return (
    <>
      <h2>Plans</h2>
      {budgets.length === 0 ? <p className="muted">No plan yet. Start one below, then load your books.</p> : null}
      {budgets.map((b) => (
        <div className="card card-link" key={b.id as string}>
          <a href={`/app/${tenant}/plan/${b.id}`}>{b.name as string}</a> <span className="muted">{b.entity as string}</span>
        </div>
      ))}
      <nav className="link-list" aria-label="Business settings">
        {entities.length ? <a href={`/app/${tenant}/books`}>Load your books (profit and loss by month)</a> : null}
        <a href={`/app/${tenant}/billing`}>Plan and billing</a>
        <a href={`/app/${tenant}/assistants`}>Connected assistants</a>
        <a href={`/app/${tenant}/wordpress`}>WordPress</a>
        <a href={`/app/${tenant}/alerts`}>Alerts</a>
        <a href={`/app/${tenant}/people`}>People</a>
        <a href={`/app/${tenant}/settings`}>Account settings</a>
      </nav>
      {budgets.length ? (
        <details className="start-more" open={error || undefined}>
          <summary>Start another plan</summary>
          {startForm}
        </details>
      ) : (
        <>
          <h2>Start a plan</h2>
          {startForm}
        </>
      )}
    </>
  );
}
