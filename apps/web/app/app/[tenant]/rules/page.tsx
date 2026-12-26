import type { Metadata } from "next";
import { canAddTransactions, listRules, pendingRuleMatches, type RuleRow } from "@livingbudget/core";
import { deleteRule, newRule, runRules, saveRule, shiftRule } from "../rule-actions";
import { ErrorNote, StatusNote } from "@/lib/error";
import { usd } from "@/lib/money";
import { inTenant } from "@/lib/server";

export const metadata: Metadata = { title: "Category rules | Living Budget" };

type Opt = { id: string; name: string };
const dollars = (c: bigint | null) => (c === null ? undefined : `${c / 100n}.${(c % 100n).toString().padStart(2, "0")}`);

function describe(r: RuleRow): string {
  const parts: string[] = [];
  if (r.payeeContains) parts.push(`the payee has "${r.payeeContains}"`);
  if (r.direction !== "any") {
    const what = r.direction === "out" ? "money out" : "money in";
    if (r.minCents !== null && r.maxCents !== null) parts.push(`${what} from ${usd(r.minCents)} to ${usd(r.maxCents)}`);
    else if (r.minCents !== null) parts.push(`${what} of ${usd(r.minCents)} or more`);
    else if (r.maxCents !== null) parts.push(`${what} up to ${usd(r.maxCents)}`);
    else parts.push(`it is ${what}`);
  }
  if (r.account) parts.push(`it is in ${r.account}`);
  return `When ${parts.join(" and ")}`;
}

function Fields({ cats, accounts, r }: { cats: Opt[]; accounts: Opt[]; r?: RuleRow }) {
  return (
    <>
      <label>
        Payee has
        <input name="payee" maxLength={200} defaultValue={r?.payeeContains ?? undefined} placeholder="corner market" />
      </label>
      <label>
        Money
        <select name="direction" defaultValue={r?.direction ?? "out"}>
          <option value="out">Out</option>
          <option value="in">In</option>
          <option value="any">Either</option>
        </select>
      </label>
      <label>
        From (optional)
        <input name="min" inputMode="decimal" defaultValue={dollars(r?.minCents ?? null)} placeholder="0.00" style={{ width: 100 }} />
      </label>
      <label>
        To (optional)
        <input name="max" inputMode="decimal" defaultValue={dollars(r?.maxCents ?? null)} placeholder="0.00" style={{ width: 100 }} />
      </label>
      <label>
        Account
        <select name="account" defaultValue={r?.accountId ?? ""}>
          <option value="">Any account</option>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Category
        <select name="category" required defaultValue={r?.categoryId ?? ""}>
          <option value="" disabled>
            Pick one
          </option>
          {cats.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
    </>
  );
}

export default async function RulesPage({ params, searchParams }: { params: Promise<{ tenant: string }>; searchParams: Promise<{ error?: string; note?: string }> }) {
  const { tenant } = await params;
  const q = await searchParams;
  const data = await inTenant(tenant, async (tx, c) => ({
    rules: await listRules(tx),
    pending: await pendingRuleMatches(tx),
    cats: (await tx`SELECT id, name FROM categories WHERE active ORDER BY name, id`).map((r) => ({ id: r.id as string, name: r.name as string })),
    accounts: (await tx`SELECT id, name FROM accounts WHERE active ORDER BY name, id`).map((r) => ({ id: r.id as string, name: r.name as string })),
    edit: canAddTransactions(c),
  }));

  return (
    <>
      <h1>Category rules</h1>
      <ErrorNote error={q.error} />
      <StatusNote note={q.note} />
      <p className="muted">
        New transactions are sorted by these rules first, top to bottom; the first one that matches sets the category. Rules never change a category you picked yourself. &quot;Always for this payee&quot; on the{" "}
        <a href={`/app/${tenant}/transactions`}>Transactions</a> screen adds a rule here too.
      </p>

      {data.pending > 0 && data.edit ? (
        <div className="card">
          <p>
            {data.pending} {data.pending === 1 ? "transaction has" : "transactions have"} no category and {data.pending === 1 ? "matches" : "match"} a rule.
          </p>
          <form action={runRules.bind(null, tenant)}>
            <button type="submit">Sort them now</button>
          </form>
        </div>
      ) : null}

      <div className="card">
        <h2>Your rules</h2>
        {data.rules.length === 0 ? <p className="muted">No rules yet.</p> : null}
        <ol style={{ paddingLeft: 20 }}>
          {data.rules.map((r, i) => (
            <li key={r.id} style={{ marginBottom: 10 }}>
              {describe(r)}, use <strong>{r.category}</strong>.
              {data.edit ? (
                <div className="row" style={{ marginTop: 4 }}>
                  {i > 0 ? (
                    <form action={shiftRule.bind(null, tenant)}>
                      <input type="hidden" name="id" value={r.id} />
                      <input type="hidden" name="dir" value="up" />
                      <button type="submit" className="plain" aria-label={`Move rule ${i + 1} up`}>
                        Up
                      </button>
                    </form>
                  ) : null}
                  {i < data.rules.length - 1 ? (
                    <form action={shiftRule.bind(null, tenant)}>
                      <input type="hidden" name="id" value={r.id} />
                      <input type="hidden" name="dir" value="down" />
                      <button type="submit" className="plain" aria-label={`Move rule ${i + 1} down`}>
                        Down
                      </button>
                    </form>
                  ) : null}
                  <details>
                    <summary>Change</summary>
                    <form className="row" action={saveRule.bind(null, tenant)} style={{ marginTop: 6 }}>
                      <input type="hidden" name="id" value={r.id} />
                      <Fields cats={data.cats} accounts={data.accounts} r={r} />
                      <button type="submit">Save</button>
                    </form>
                  </details>
                  <form action={deleteRule.bind(null, tenant)}>
                    <input type="hidden" name="id" value={r.id} />
                    <button type="submit" className="danger">
                      Remove
                    </button>
                  </form>
                </div>
              ) : null}
            </li>
          ))}
        </ol>
      </div>

      {data.edit ? (
        <div className="card">
          <h2>Add a rule</h2>
          {data.cats.length === 0 ? (
            <p className="muted">
              Add a category first on the <a href={`/app/${tenant}`}>budget home</a>.
            </p>
          ) : (
            <form className="row" action={newRule.bind(null, tenant)}>
              <Fields cats={data.cats} accounts={data.accounts} />
              <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <input type="checkbox" name="apply" defaultChecked /> Sort past transactions with no category too
              </label>
              <button type="submit">Add rule</button>
            </form>
          )}
        </div>
      ) : (
        <p className="muted">Viewers cannot change rules.</p>
      )}
    </>
  );
}
