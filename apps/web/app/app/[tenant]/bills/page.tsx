import type { Metadata } from "next";
import { billSuggestions, canEditBudget, FREQUENCIES, listBills, upcomingBills } from "@livingbudget/core";
import { acceptSuggestion, endBill, lockBill, saveBill, saveNewBill, skipSuggestion } from "../bill-actions";
import { ErrorNote, StatusNote } from "@/lib/error";
import { usd } from "@/lib/money";
import { inTenant, todayIn } from "@/lib/server";

export const metadata: Metadata = { title: "Bills | Living Budget" };

const FREQ_LABEL: Record<string, string> = {
  weekly: "Every week",
  biweekly: "Every 2 weeks",
  semimonthly: "Twice a month",
  monthly: "Every month",
  quarterly: "Every 3 months",
  yearly: "Every year",
};
const day = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
const dollars = (c: bigint) => `${c / 100n}.${(c % 100n).toString().padStart(2, "0")}`;

type Cat = { id: string; name: string };

function BillFields({ cats, v }: { cats: Cat[]; v?: { name: string; categoryId: string; amountCents: bigint; frequency: string; startsOn: string; endsOn: string | null; matchPayee: string | null; paidBy: string | null } }) {
  return (
    <>
      <label>
        Name
        <input name="name" required maxLength={80} defaultValue={v?.name} placeholder="Rent" />
      </label>
      <label>
        Amount
        <input name="amount" required inputMode="decimal" defaultValue={v ? dollars(v.amountCents) : undefined} placeholder="85.00" style={{ width: 110 }} />
      </label>
      <label>
        How often
        <select name="frequency" defaultValue={v?.frequency ?? "monthly"}>
          {FREQUENCIES.map((f) => (
            <option key={f} value={f}>
              {FREQ_LABEL[f]}
            </option>
          ))}
        </select>
      </label>
      <label>
        {v ? "First due date" : "Next due date"}
        <input name="starts" type="date" required defaultValue={v?.startsOn} />
      </label>
      <label>
        Category
        <select name="category" required defaultValue={v?.categoryId ?? ""}>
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
      <label>
        Last date (optional)
        <input name="ends" type="date" defaultValue={v?.endsOn ?? undefined} />
      </label>
      <label>
        Payee on statement (optional)
        <input name="payee" maxLength={200} defaultValue={v?.matchPayee ?? undefined} placeholder="city water" />
      </label>
      <label>
        Who pays it (optional)
        <input name="paidBy" maxLength={60} defaultValue={v?.paidBy ?? undefined} />
      </label>
    </>
  );
}

export default async function BillsPage({ params, searchParams }: { params: Promise<{ tenant: string }>; searchParams: Promise<{ error?: string; note?: string }> }) {
  const { tenant } = await params;
  const q = await searchParams;
  const data = await inTenant(tenant, async (tx, c) => {
    const [t] = await tx`SELECT timezone FROM tenants`;
    const today = todayIn(t!.timezone as string);
    const bills = await listBills(tx, today);
    const cats = (await tx`SELECT id, name FROM categories WHERE active AND kind <> 'income' ORDER BY name, id`).map((r) => ({ id: r.id as string, name: r.name as string }));
    return {
      today,
      bills,
      cats,
      upcoming: await upcomingBills(tx, today, bills),
      suggestions: await billSuggestions(tx, today, bills),
      edit: canEditBudget(c),
      reminders: c.features.has("alerts"),
      canLock: c.features.has("locked_commitments"),
    };
  });
  const catName = new Map(data.cats.map((c) => [c.id, c.name]));
  const dueTotal = data.upcoming.filter((u) => !u.paid && u.dueOn >= data.today).reduce((a, u) => a + u.amountCents, 0n);

  return (
    <>
      <h1>Bills</h1>
      <ErrorNote error={q.error} />
      <StatusNote note={q.note} />

      <div className="card">
        <h2>Next 30 days</h2>
        {data.upcoming.length === 0 ? (
          <p className="muted">{data.bills.length ? "Nothing due in the next 30 days." : "Add a bill below and its due dates show here."}</p>
        ) : (
          <>
            <table>
              <tbody>
                {data.upcoming.map((u) => (
                  <tr key={`${u.billId}-${u.dueOn}`}>
                    <td>{day(u.dueOn)}</td>
                    <td>{u.name}</td>
                    <td className="muted">{u.category}</td>
                    <td style={{ textAlign: "right" }}>{usd(u.amountCents)}</td>
                    <td className={u.paid ? "good" : u.dueOn < data.today ? "bad" : "muted"}>{u.paid ? "Looks paid" : u.dueOn < data.today ? "Past due date" : "Due"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="muted">
              Still to pay in the next 30 days: <strong>{usd(dueTotal)}</strong>. A bill looks paid when a charge in its category (or from its payee) within 10% of the amount posts a few days around the due date.
            </p>
          </>
        )}
        <p className="muted">
          {data.reminders ? (
            <>
              We email a reminder 3 days before a bill is due, unless it already looks paid. The email names the bill and the date, never the amount. <a href={`/app/${tenant}/alerts`}>Choose your emails</a>
            </>
          ) : (
            <>
              Bill reminder emails are part of the Personal plan. <a href={`/app/${tenant}/billing`}>See plans</a>
            </>
          )}
        </p>
      </div>

      {data.suggestions.length && data.edit ? (
        <div className="card">
          <h2>These look like bills</h2>
          <p className="muted">Charges that repeat on a schedule at about the same amount. Add one as a bill, or tell us it is not one.</p>
          <table>
            <tbody>
              {data.suggestions.map((s) => (
                <tr key={s.payee}>
                  <td>{s.label}</td>
                  <td>
                    {usd(s.amountCents)} <span className="muted">{FREQ_LABEL[s.frequency]?.toLowerCase()}</span>
                  </td>
                  <td className="muted">
                    {s.occurrences} times, next about {day(s.nextDue)}
                  </td>
                  <td>
                    <form action={acceptSuggestion.bind(null, tenant)} style={{ display: "flex", gap: 6 }}>
                      <input type="hidden" name="payee" value={s.payee} />
                      {s.categoryId && catName.has(s.categoryId) ? null : (
                        <select name="category" required defaultValue="" aria-label={`Category for ${s.label}`}>
                          <option value="" disabled>
                            Category
                          </option>
                          {data.cats.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      )}
                      <button type="submit">Add as bill</button>
                    </form>
                  </td>
                  <td>
                    <form action={skipSuggestion.bind(null, tenant)}>
                      <input type="hidden" name="payee" value={s.payee} />
                      <button type="submit" className="plain">
                        Not a bill
                      </button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      <div className="card">
        <h2>Your bills</h2>
        {data.bills.length === 0 ? <p className="muted">No bills yet.</p> : null}
        {data.bills.map((b) => (
          <details key={b.id} style={{ marginBottom: 8 }}>
            <summary>
              <strong>{b.name}</strong> {usd(b.amountCents)} <span className="muted">{FREQ_LABEL[b.frequency]?.toLowerCase()}, {b.category}</span>
              {b.nextDue ? <span className="muted"> · next {day(b.nextDue)}</span> : <span className="muted"> · no more due dates</span>}
              {b.locked ? <span className="muted"> · locked in plan</span> : null}
              {b.paidBy ? <span className="muted"> · {b.paidBy} pays</span> : null}
            </summary>
            {b.debtId ? (
              <p className="muted">
                This is a debt payment. Change it on <a href={`/app/${tenant}/debts`}>Debts</a>.
              </p>
            ) : data.edit ? (
              <>
                <form className="row" action={saveBill.bind(null, tenant)} style={{ marginTop: 8 }}>
                  <input type="hidden" name="id" value={b.id} />
                  <BillFields cats={data.cats} v={b} />
                  <button type="submit">Save</button>
                </form>
                <div className="row" style={{ marginTop: 6 }}>
                  {data.canLock ? (
                    <form action={lockBill.bind(null, tenant)}>
                      <input type="hidden" name="id" value={b.id} />
                      <input type="hidden" name="lock" value={b.locked ? "0" : "1"} />
                      <button type="submit" className="plain">
                        {b.locked ? "Unlock" : "Lock in plan"}
                      </button>
                    </form>
                  ) : null}
                  <form action={endBill.bind(null, tenant)}>
                    <input type="hidden" name="id" value={b.id} />
                    <button type="submit" className="danger">
                      Stop this bill
                    </button>
                  </form>
                </div>
              </>
            ) : null}
          </details>
        ))}
        {data.edit ? (
          <>
            <h3>Add a bill</h3>
            {data.cats.length === 0 ? (
              <p className="muted">
                Add a category first on the <a href={`/app/${tenant}`}>budget home</a>.
              </p>
            ) : (
              <form className="row" action={saveNewBill.bind(null, tenant)}>
                <BillFields cats={data.cats} />
                {data.canLock ? (
                  <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
                    <input type="checkbox" name="lock" /> Lock in plan
                  </label>
                ) : null}
                <button type="submit">Add bill</button>
              </form>
            )}
            <p className="muted">A locked bill keeps its amount in the plan: a checkup never suggests going below it.</p>
          </>
        ) : (
          <p className="muted">Only an owner or editor can change bills.</p>
        )}
      </div>
    </>
  );
}
