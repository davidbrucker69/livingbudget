import type { Metadata } from "next";
import { canAddTransactions, MAX_SPLIT_PARTS, monthTransactions } from "@livingbudget/core";
import { addMonths, monthLabel } from "@livingbudget/engine";
import { categorize, oneTime } from "../actions";
import { changeTransaction, newTransaction, noteTransaction, removeTransaction, split, unsplit } from "../txn-actions";
import { ErrorNote, StatusNote } from "@/lib/error";
import { usd } from "@/lib/money";
import { inTenant, todayIn } from "@/lib/server";

export const metadata: Metadata = { title: "Transactions | Living Budget" };

export default async function Transactions({ params, searchParams }: { params: Promise<{ tenant: string }>; searchParams: Promise<{ month?: string; error?: string; note?: string }> }) {
  const { tenant } = await params;
  const q = await searchParams;
  const data = await inTenant(tenant, async (tx, c) => {
    const [t] = await tx`SELECT timezone FROM tenants`;
    const month = q.month && /^\d{4}-\d{2}$/.test(q.month) ? q.month : todayIn(t!.timezone as string).slice(0, 7);
    return {
      month,
      rows: await monthTransactions(tx, month),
      categories: [...(await tx`SELECT id, name FROM categories WHERE active ORDER BY name`)].map((r) => ({ id: r.id as string, name: r.name as string })),
      accounts: [...(await tx`SELECT id, name FROM accounts WHERE active ORDER BY name, id`)].map((r) => ({ id: r.id as string, name: r.name as string })),
      today: todayIn(t!.timezone as string),
      edit: canAddTransactions(c),
    };
  });
  const path = `/app/${tenant}/transactions`;
  return (
    <>
      <h1>Transactions</h1>
      <p className="muted">
        <a href={`/app/${tenant}/rules`}>Category rules</a> sort new transactions for you.
      </p>
      <ErrorNote error={q.error} />
      <StatusNote note={q.note} />
      <p>
        <a href={`${path}?month=${addMonths(data.month, -1)}`}>Earlier</a> · <strong>{monthLabel(data.month)}</strong> ·{" "}
        <a href={`${path}?month=${addMonths(data.month, 1)}`}>Later</a>
      </p>
      {data.edit && data.accounts.length ? (
        <details className="card" style={{ marginBottom: 12 }}>
          <summary>Add a transaction</summary>
          <form className="row" action={newTransaction.bind(null, tenant)} style={{ marginTop: 8 }}>
            <TxnFields accounts={data.accounts} categories={data.categories} date={data.month === data.today.slice(0, 7) ? data.today : `${data.month}-01`} />
            <button type="submit">Add</button>
          </form>
        </details>
      ) : null}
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
                  {r.split_total_cents !== null ? <span className="muted"> (split from {usd(r.split_total_cents as bigint)})</span> : null}
                  {r.split_of ? <span className="muted"> (part of a split)</span> : null}
                  {r.source === "manual" && !r.split_of ? <span className="muted"> (added by hand)</span> : null}
                  <div className="muted">{r.account as string}</div>
                  {r.note ? <div className="muted" style={{ fontStyle: "italic" }}>{r.note as string}</div> : null}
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
                  {data.edit ? <More r={r} tenant={tenant} month={data.month} accounts={data.accounts} categories={data.categories} /> : null}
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

type Opt = { id: string; name: string };
const dollarsOf = (c: bigint) => {
  const a = c < 0n ? -c : c;
  return `${a / 100n}.${(a % 100n).toString().padStart(2, "0")}`;
};

function Options({ list, empty }: { list: readonly Opt[]; empty?: string }) {
  return (
    <>
      {empty !== undefined ? <option value="">{empty}</option> : null}
      {list.map((o) => (
        <option key={o.id as string} value={o.id as string}>
          {o.name as string}
        </option>
      ))}
    </>
  );
}

function TxnFields({ accounts, categories, date, v }: { accounts: readonly Opt[]; categories: readonly Opt[]; date: string; v?: Record<string, unknown> }) {
  const amount = v ? (v.amount_cents as bigint) : null;
  return (
    <>
      <label>
        Date
        <input name="date" type="date" required defaultValue={(v?.date as string | undefined) ?? date} />
      </label>
      <label>
        Paid to or from
        <input name="payee" required maxLength={200} defaultValue={v?.payee as string | undefined} placeholder="Farmers market" />
      </label>
      <label>
        <select name="direction" aria-label="Money in or out" defaultValue={amount !== null && amount > 0n ? "in" : "out"}>
          <option value="out">Money out</option>
          <option value="in">Money in</option>
        </select>
      </label>
      <label>
        Amount
        <input name="amount" required inputMode="decimal" defaultValue={amount !== null ? dollarsOf(amount) : undefined} placeholder="25.00" style={{ width: 110 }} />
      </label>
      <label>
        Account
        <select name="account" required defaultValue={(v?.account_id as string | undefined) ?? (accounts[0]?.id as string)}>
          <Options list={accounts} />
        </select>
      </label>
      <label>
        Category
        <select name="category" defaultValue={(v?.category_id as string | null | undefined) ?? ""}>
          <Options list={categories} empty="Uncategorized" />
        </select>
      </label>
      <label>
        Note
        <input name="note" maxLength={500} defaultValue={(v?.note as string | null | undefined) ?? undefined} />
      </label>
    </>
  );
}

function More({ r, tenant, month, accounts, categories }: { r: Record<string, unknown>; tenant: string; month: string; accounts: readonly Opt[]; categories: readonly Opt[] }) {
  const id = r.id as string;
  const manual = r.source === "manual" && !r.split_of;
  const whole = (r.split_total_cents as bigint | null) ?? (r.amount_cents as bigint);
  const canSplit = !r.split_of && !r.transfer;
  return (
    <details style={{ marginTop: 6 }}>
      <summary style={{ fontSize: "0.9rem" }}>More</summary>
      {manual && r.split_total_cents === null ? (
        <form className="row" action={changeTransaction.bind(null, tenant, month)} style={{ marginTop: 8 }}>
          <input type="hidden" name="transaction" value={id} />
          <TxnFields accounts={accounts} categories={categories} date={r.date as string} v={r} />
          <button type="submit">Save</button>
        </form>
      ) : (
        <form className="row" action={noteTransaction.bind(null, tenant, month)} style={{ marginTop: 8 }}>
          <input type="hidden" name="transaction" value={id} />
          <label>
            Note
            <input name="note" maxLength={500} defaultValue={(r.note as string | null) ?? undefined} />
          </label>
          <button type="submit" className="plain">
            Save note
          </button>
        </form>
      )}
      {canSplit ? (
        <form action={split.bind(null, tenant, month)} style={{ marginTop: 10 }}>
          <input type="hidden" name="transaction" value={id} />
          <strong style={{ fontSize: "0.9rem" }}>Split {usd(whole < 0n ? -whole : whole)} across categories</strong>
          {Array.from({ length: 4 }, (_, i) => (
            <div className="row" key={i} style={{ marginTop: 4 }}>
              <select name={`category${i}`} aria-label={`Part ${i + 1} category`} defaultValue={i === 0 ? ((r.category_id as string | null) ?? "") : ""}>
                <Options list={categories} empty="Uncategorized" />
              </select>
              <input name={`amount${i}`} inputMode="decimal" aria-label={`Part ${i + 1} amount`} placeholder="0.00" style={{ width: 100 }} />
            </div>
          ))}
          <div className="row" style={{ marginTop: 6 }}>
            <button type="submit" className="plain">
              {r.split_total_cents !== null ? "Split again" : "Split"}
            </button>
            <span className="muted" style={{ fontSize: "0.85rem" }}>Up to {MAX_SPLIT_PARTS} parts; they must add up to the whole.</span>
          </div>
        </form>
      ) : null}
      <div className="row" style={{ marginTop: 8 }}>
        {r.split_total_cents !== null ? (
          <form action={unsplit.bind(null, tenant, month)}>
            <input type="hidden" name="transaction" value={id} />
            <button type="submit" className="plain">
              Undo the split
            </button>
          </form>
        ) : null}
        {manual ? (
          <form action={removeTransaction.bind(null, tenant, month)}>
            <input type="hidden" name="transaction" value={id} />
            <button type="submit" className="danger">
              Remove
            </button>
          </form>
        ) : null}
      </div>
    </details>
  );
}
