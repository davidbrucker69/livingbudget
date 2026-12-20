import { monthTransactions } from "@livingbudget/core";
import { addMonths, monthLabel } from "@livingbudget/engine";
import { categorize, oneTime } from "../actions";
import { ErrorNote } from "@/lib/error";
import { usd } from "@/lib/money";
import { inTenant, todayIn } from "@/lib/server";

export default async function Transactions({ params, searchParams }: { params: Promise<{ tenant: string }>; searchParams: Promise<{ month?: string; error?: string; note?: string }> }) {
  const { tenant } = await params;
  const q = await searchParams;
  const data = await inTenant(tenant, async (tx) => {
    const [t] = await tx`SELECT timezone FROM tenants`;
    const month = q.month && /^\d{4}-\d{2}$/.test(q.month) ? q.month : todayIn(t!.timezone as string).slice(0, 7);
    return {
      month,
      rows: await monthTransactions(tx, month),
      categories: await tx`SELECT id, name FROM categories WHERE active ORDER BY name`,
    };
  });
  const path = `/app/${tenant}/transactions`;
  return (
    <>
      <h1>Transactions</h1>
      <ErrorNote error={q.error} />
      {q.note ? <p className="note">{q.note.slice(0, 200)}</p> : null}
      <p>
        <a href={`${path}?month=${addMonths(data.month, -1)}`}>Earlier</a> · <strong>{monthLabel(data.month)}</strong> ·{" "}
        <a href={`${path}?month=${addMonths(data.month, 1)}`}>Later</a>
      </p>
      {data.rows.length === 0 ? <p className="muted">Nothing this month.</p> : null}
      <div className="card">
        <table>
          <tbody>
            {data.rows.map((r) => (
              <tr key={r.id as string}>
                <td className="hide muted">{r.date as string}</td>
                <td>
                  {r.payee as string}
                  {r.transfer ? <span className="muted"> (transfer)</span> : null}
                  {r.one_time ? <span className="muted"> (one time)</span> : null}
                  <div className="muted">{r.account as string}</div>
                </td>
                <td className="num">{usd(r.amount_cents as bigint)}</td>
                <td>
                  <form className="row" action={categorize.bind(null, tenant, data.month)}>
                    <input type="hidden" name="transaction" value={r.id as string} />
                    <select name="category" defaultValue={(r.category_id as string | null) ?? ""} aria-label="Category">
                      <option value="">Uncategorized</option>
                      {data.categories.map((c) => (
                        <option key={c.id as string} value={c.id as string}>
                          {c.name as string}
                        </option>
                      ))}
                    </select>
                    <label style={{ display: "flex", gap: 4, alignItems: "center" }}>
                      <input type="checkbox" name="always" /> Always for this payee
                    </label>
                    <button className="plain" type="submit">
                      Save
                    </button>
                  </form>
                  <form action={oneTime.bind(null, tenant, data.month)}>
                    <input type="hidden" name="transaction" value={r.id as string} />
                    <input type="hidden" name="value" value={r.one_time ? "no" : "yes"} />
                    <button className="plain" type="submit" style={{ marginTop: 6, fontSize: "0.85rem", padding: "4px 10px" }}>
                      {r.one_time ? "Count it normally" : "One time, leave out of the pace"}
                    </button>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h2>Download</h2>
      <p>
        {monthLabel(data.month)}:{" "}
        <a href={`${path}/export?from=${data.month}&to=${data.month}`} download>
          Excel (.xlsx)
        </a>{" "}
        ·{" "}
        <a href={`${path}/export?from=${data.month}&to=${data.month}&format=csv`} download>
          CSV
        </a>
      </p>
      <p>
        Twelve months to {monthLabel(data.month)}:{" "}
        <a href={`${path}/export?from=${addMonths(data.month, -11)}&to=${data.month}`} download>
          Excel (.xlsx)
        </a>{" "}
        ·{" "}
        <a href={`${path}/export?from=${addMonths(data.month, -11)}&to=${data.month}&format=csv`} download>
          CSV
        </a>
      </p>
      <p>
        <a href={`/app/${tenant}`}>Back</a>
      </p>
    </>
  );
}
