import { addAccount, addBudget, addCategory } from "./actions";
import { BusinessHome } from "./business-home";
import { WelcomeBanner } from "./welcome-banner";
import { budgetYearFor, canEditBudget, setupState } from "@livingbudget/core";
import { ErrorNote } from "@/lib/error";
import { inTenant, todayIn } from "@/lib/server";

const KIND_LABEL: Record<string, string> = {
  income: "Income",
  fixed_bill: "Fixed bill",
  variable: "Spending",
  savings: "Savings",
  debt_payment: "Debt payment",
  goal: "Goal",
};

export default async function Household({ params, searchParams }: { params: Promise<{ tenant: string }>; searchParams: Promise<{ error?: string; welcome?: string; joined?: string }> }) {
  const { tenant } = await params;
  const { error, welcome, joined } = await searchParams;
  const data = await inTenant(tenant, async (tx, c) => ({
    caller: c,
    t: (await tx`SELECT name, mode, timezone FROM tenants`)[0]!,
    accounts: await tx`SELECT id, name, type FROM accounts WHERE active ORDER BY name`,
    categories: await tx`SELECT id, name, kind, flexible FROM categories WHERE active ORDER BY kind, name`,
    budgets: await tx`SELECT b.id, b.name, b.budget_year, b.status, b.mode, e.name AS entity FROM budgets b LEFT JOIN legal_entities e ON e.id = b.entity_id
      ORDER BY b.budget_year DESC, b.name`,
    setup: await setupState(tx, c),
    entities: await tx`SELECT id, name FROM legal_entities WHERE active ORDER BY name`,
  }));
  if (data.t.mode === "business") {
    return (
      <>
        {welcome === "1" ? <WelcomeBanner tenant={tenant} plan={data.caller.plan} /> : null}
        <h1>{data.t.name as string}</h1>
        <ErrorNote error={error} />
      {joined === "1" ? <p className="note">You joined {data.t.name as string}.</p> : null}
        <p className="muted">
          Plan: {data.caller.plan.replace("_", " ")}. Your role: {data.caller.role.replace("_", " ")}.
        </p>
        <BusinessHome tenant={tenant} budgets={data.budgets.filter((b) => b.mode === "business")} entities={data.entities} setup={canEditBudget(data.caller) && data.caller.features.has("business_budget") ? data.setup : null} />
      </>
    );
  }
  const year = budgetYearFor(todayIn(data.t.timezone as string));
  const home = `/app/${tenant}`;
  return (
    <>
      {welcome === "1" ? <WelcomeBanner tenant={tenant} plan={data.caller.plan} /> : null}
      <h1>{data.t.name as string}</h1>
      <ErrorNote error={error} />
      {joined === "1" ? <p className="note">You joined {data.t.name as string}.</p> : null}
      <p className="muted">
        Plan: {data.caller.plan.replace("_", " ")}. Your role: {data.caller.role.replace("_", " ")}.
      </p>

      {canEditBudget(data.caller) && data.setup !== "done" ? (
        <div className="card">
          <h2 style={{ marginTop: 0 }}>{data.setup === "open" ? "Pick up where you left off" : "Set up your plan, step by step"}</h2>
          <p>
            {data.setup === "open"
              ? "Your answers are saved. Nothing changes in your budget until you finish."
              : "Start with where you are and what you want. In about 15 minutes you have a budget that fits, a plan for any debt, and money left for you."}
          </p>
          <a className="btn-open-budget" href={`${home}/setup`}>
            {data.setup === "open" ? "Continue setup" : "Start setup"}
          </a>
          {data.budgets.length === 0 ? <p className="muted">Rather do it by hand? Everything you need is below.</p> : null}
        </div>
      ) : null}

      <h2>Budgets</h2>
      {data.budgets.length === 0 ? <p className="muted">No budget yet. Add your categories, then start one below.</p> : null}
      {data.budgets.map((b) => (
        <div className="card" key={b.id as string}>
          <a href={`/app/${tenant}/budget/${b.id}`}>{b.name as string}</a> <span className="muted">{String(b.budget_year)}, {b.status as string}</span>
        </div>
      ))}

      <p>
        <a href={`${home}/forecast`}>Forecast</a> · <a href={`${home}/debts`}>Debts</a> · <a href={`${home}/goals`}>Goals</a> · <a href={`${home}/bills`}>Bills</a>
        {data.setup === "done" && canEditBudget(data.caller) ? (
          <>
            {" "}
            · <a href={`${home}/setup`}>Go through setup again</a>
          </>
        ) : null}
      </p>

      <h2>Accounts</h2>
      {data.accounts.map((a) => (
        <div key={a.id as string}>
          {a.name as string} <span className="muted">({a.type as string})</span>
        </div>
      ))}
      <form className="row" action={addAccount.bind(null, tenant)}>
        <label>
          Account name
          <input name="name" required maxLength={80} placeholder="Checking" />
        </label>
        <label>
          Type
          <select name="type">
            <option value="checking">Checking</option>
            <option value="savings">Savings</option>
            <option value="credit_card">Credit card</option>
            <option value="cash">Cash</option>
            <option value="loan">Loan</option>
            <option value="other">Other</option>
          </select>
        </label>
        <button type="submit">Add account</button>
      </form>
      <p>
        <a href={`/app/${tenant}/banks`}>Link a bank</a>
        {data.accounts.length ? (
          <>
            {" "}
            · <a href={`/app/${tenant}/import`}>Import a bank file</a> · <a href={`/app/${tenant}/transactions`}>Transactions</a> · <a href={`/app/${tenant}/rules`}>Category rules</a>
          </>
        ) : null}{" "}
        · <a href={`/app/${tenant}/billing`}>Plan and billing</a> · <a href={`/app/${tenant}/assistants`}>Connected assistants</a> · <a href={`/app/${tenant}/wordpress`}>WordPress</a> · <a href={`/app/${tenant}/alerts`}>Alerts</a> · <a href={`/app/${tenant}/people`}>People</a> · <a href={`/app/${tenant}/settings`}>Account settings</a>
      </p>

      <h2>Categories</h2>
      <table>
        <tbody>
          {data.categories.map((c) => (
            <tr key={c.id as string}>
              <td>{c.name as string}</td>
              <td className="muted">
                {KIND_LABEL[c.kind as string]}
                {c.flexible ? ", flexible" : ""}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <form className="row" action={addCategory.bind(null, tenant)} style={{ marginTop: 10 }}>
        <label>
          Category
          <input name="name" required maxLength={60} placeholder="Groceries" />
        </label>
        <label>
          Kind
          <select name="kind" defaultValue="variable">
            {Object.entries(KIND_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <label style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <input type="checkbox" name="flexible" /> Flexible
        </label>
        <button type="submit">Add category</button>
      </form>

      {data.categories.length ? (
        <>
          <h2>Start a budget</h2>
          <form className="stack" action={addBudget.bind(null, tenant)}>
            <label>
              Year
              <input name="year" type="number" defaultValue={year} min={2000} max={2200} required />
            </label>
            <label>
              Name
              <input name="name" maxLength={80} placeholder={`Budget ${year}`} />
            </label>
            <p className="muted">Monthly plan for each category ($ per month). Leave one blank to start it at $0.00.</p>
            {data.categories.map((c) => (
              <label key={c.id as string}>
                {c.name as string} ($ per month)
                <input name={`plan:${c.id}`} inputMode="decimal" placeholder="0.00" />
              </label>
            ))}
            <button type="submit">Start the budget</button>
          </form>
        </>
      ) : null}
    </>
  );
}
