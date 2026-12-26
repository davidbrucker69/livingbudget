import type { Metadata } from "next";
import { canEditBudget, debtFreeMonth, debtPlan, isPayoffOrder, listDebts, myWhys, payoffView, type DebtRow } from "@livingbudget/core";
import { endDebt, saveBalance, saveDebt, saveNewDebt, savePayoff } from "../debt-actions";
import { longDate, monthName } from "@/lib/dates";
import { BUSINESS_DEBTS, DEBT_LABEL, HOUSEHOLD_DEBTS } from "@/lib/debt-kinds";
import { ErrorNote, StatusNote } from "@/lib/error";
import { dollarsToCents, usd } from "@/lib/money";
import { inTenant, todayIn } from "@/lib/server";
import { WhyList } from "@/lib/why-list";

export const metadata: Metadata = { title: "Debts | Living Budget" };

const ORDER_LABEL = { smallest: "Smallest balance first", highest_rate: "Highest rate first" } as const;
const dollars = (c: bigint) => `${c / 100n}.${(c % 100n).toString().padStart(2, "0")}`;
const percent = (milli: number) => `${(milli / 1000).toFixed(3).replace(/0$/, "")}%`;

export default async function DebtsPage({ params, searchParams }: { params: Promise<{ tenant: string }>; searchParams: Promise<{ error?: string; note?: string; order?: string; extra?: string }> }) {
  const { tenant } = await params;
  const q = await searchParams;
  // Trying another order or extra shows the result and saves nothing.
  const typed = typeof q.extra === "string" ? dollarsToCents(q.extra) : null;
  const trying = { ...(isPayoffOrder(q.order) ? { order: q.order } : {}), ...(typed !== null && typed >= 0n && typed <= 1_000_000_00n ? { extraCents: typed } : {}) };
  const data = await inTenant(tenant, async (tx, c) => {
    const [t] = await tx`SELECT timezone, mode FROM tenants`;
    const today = todayIn(t!.timezone as string);
    const paid = c.features.has("payoff_forecast");
    return {
      business: t!.mode === "business",
      debts: await listDebts(tx),
      saved: await debtPlan(tx),
      freeMonth: await debtFreeMonth(tx, today),
      view: paid ? await payoffView(tx, c, today, trying) : null,
      whys: await myWhys(tx, c),
      edit: canEditBudget(c),
    };
  });
  const { view: v, saved } = data;
  const owed = data.debts.reduce((a, d) => a + d.balanceCents, 0n);
  const isTrial = !!v && (v.plan.order !== (saved?.order ?? "smallest") || v.plan.extraCents !== (saved?.extraCents ?? 0n));

  return (
    <>
      <h1>Debts</h1>
      <ErrorNote error={q.error} />
      <StatusNote note={q.note} />
      <WhyList whys={data.whys} kinds={["debt"]} />
      <p className="muted">
        A plan for paying down what you owe. Living Budget never contacts a lender or moves money: you make the payments, and update a balance here when a statement comes.
      </p>
      <p className="muted">
        Finding a payment hard to make? Our <a href="/guides">free guides</a> cover how talking to a card company, a collector or the IRS generally works. They are for education, not advice.
      </p>

      {v && data.debts.length ? (
        <div className="card">
          <h2>Your payoff plan</h2>
          {v.moved ? (
            <p className="note">
              Your date has moved from {monthName(v.moved.from)} to {v.moved.to ? monthName(v.moved.to) : "no set date"}. That happens.{" "}
              {v.moved.extraToReturnCents !== null ? `${usd(v.moved.extraToReturnCents)} extra a month would bring it back, or save the plan again to go with the new date.` : "Save the plan again to go with the new date."}
            </p>
          ) : null}
          <p>
            {v.chosen.payoffMonth ? (
              <>
                {isTrial ? "You would be" : "You will be"} debt free in <strong>{monthName(v.chosen.payoffMonth)}</strong>, paying {usd(v.chosen.interestCents ?? 0n)} in interest on the way.
              </>
            ) : (
              "At these payments, the balances do not go down to zero. Try an extra amount below to see what changes that."
            )}
          </p>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>If you pay</th>
                  <th>Debt free</th>
                  <th className="num">Interest</th>
                </tr>
              </thead>
              <tbody>
                {/* With one debt there is no order to compare. */}
                {(data.debts.length === 1
                  ? ([
                      ["Only the required payment", v.minimumsOnly, false],
                      ...(v.plan.extraCents > 0n ? ([[`${usd(v.plan.extraCents)} extra`, v.chosen, true]] as const) : []),
                    ] as const)
                  : ([
                    ["Only the required payments", v.minimumsOnly, false],
                    [`${ORDER_LABEL.smallest}${v.plan.extraCents > 0n ? `, ${usd(v.plan.extraCents)} extra` : ""}`, v.smallest, v.plan.order === "smallest"],
                    [`${ORDER_LABEL.highest_rate}${v.plan.extraCents > 0n ? `, ${usd(v.plan.extraCents)} extra` : ""}`, v.highestRate, v.plan.order === "highest_rate"],
                  ] as const)
                ).map(([name, r, picked]) => (
                  <tr key={name}>
                    <td>{picked ? <strong>{name}</strong> : name}</td>
                    <td>{r.payoffMonth ? monthName(r.payoffMonth) : "Not at this pace"}</td>
                    <td className="num">{r.interestCents !== null ? usd(r.interestCents) : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <form className="row" method="get" style={{ marginTop: 14 }}>
            <PlanInputs order={v.plan.order} extraCents={v.plan.extraCents} />
            <button type="submit" className="plain">
              Try it
            </button>
            {data.edit ? (
              <button type="submit" formAction={savePayoff.bind(null, tenant)}>
                Save this plan
              </button>
            ) : null}
          </form>
          {isTrial ? <p className="muted">You are looking at a change that is not saved. Your saved plan: {ORDER_LABEL[saved?.order ?? "smallest"].toLowerCase()}, {usd(saved?.extraCents ?? 0n)} extra.</p> : null}
          <p className="muted">
            An estimate, starting next month, from the balances and rates below with no new charges. When one is paid off, its payment moves to the next. <a href={`/app/${tenant}/forecast`}>See it in your forecast</a>
          </p>
          <details>
            <summary>When each one is paid off</summary>
            <ul>
              {v.chosen.debts.map((d) => (
                <li key={d.id}>
                  {data.debts.find((x) => x.id === d.id)?.name}: {d.payoffMonth ? monthName(d.payoffMonth) : "not at this pace"}
                </li>
              ))}
            </ul>
          </details>
        </div>
      ) : data.debts.length ? (
        <div className="card">
          <h2>Your payoff plan</h2>
          <p>
            {data.freeMonth ? (
              <>
                You will be debt free in <strong>{monthName(data.freeMonth)}</strong> if you stay with this plan. This is an estimate, with no new charges.
              </>
            ) : (
              "At these payments, the balances do not go down to zero. It takes more than the required payments to bring them down."
            )}
          </p>
          {data.edit ? (
            <form className="row" action={savePayoff.bind(null, tenant)}>
              <PlanInputs order={saved?.order ?? "smallest"} extraCents={saved?.extraCents ?? 0n} />
              <button type="submit">Save this plan</button>
            </form>
          ) : null}
          <p className="muted">
            {data.business ? "A paid plan" : "The Personal plan"} compares both orders and the interest each one costs, lets you try amounts before you save, and shows 12 months of your forecast instead of two. <a href={`/app/${tenant}/billing`}>See plans</a>
          </p>
        </div>
      ) : null}

      <div className="card">
        <h2>What you owe</h2>
        {data.debts.length ? (
          <p>
            <strong>{usd(owed)}</strong> in all.
          </p>
        ) : (
          <p className="muted">No debts here.</p>
        )}
        {data.debts.map((d) => (
          <details key={d.id} style={{ marginBottom: 10 }}>
            <summary>
              <strong>{d.name}</strong> {usd(d.balanceCents)}{" "}
              <span className="muted">
                at {percent(d.rateMilliPct)}, {usd(d.minimumCents)} a month
              </span>
              {d.pastDue ? <span className="bad"> · past due</span> : null}
            </summary>
            <p className="muted">
              {DEBT_LABEL[d.kind]}. Balance as of {longDate(d.balanceOn)}
              {d.startBalanceCents > d.balanceCents ? `, down ${usd(d.startBalanceCents - d.balanceCents)} since you started.` : "."}
            </p>
            {d.paysDown ? null : <p className="bad">The required payment does not cover the interest, about {usd(d.interestCents)} a month right now, so this balance grows until you pay more than that.</p>}
            {data.edit ? (
              <>
                <form className="row" action={saveBalance.bind(null, tenant)}>
                  <input type="hidden" name="id" value={d.id} />
                  <label>
                    Balance today
                    <input name="balance" required inputMode="decimal" placeholder={dollars(d.balanceCents)} style={{ width: 130 }} />
                  </label>
                  <button type="submit">Update balance</button>
                </form>
                <details style={{ margin: "10px 0" }}>
                  <summary>Edit</summary>
                  <form className="row" action={saveDebt.bind(null, tenant)} style={{ marginTop: 8 }}>
                    <input type="hidden" name="id" value={d.id} />
                    <DebtFieldInputs d={d} business={data.business} />
                    <button type="submit">Save</button>
                  </form>
                </details>
                <div className="row">
                  <form action={endDebt.bind(null, tenant)}>
                    <input type="hidden" name="id" value={d.id} />
                    <button type="submit" name="status" value="paid" className="plain">
                      It is paid off
                    </button>
                  </form>
                  <form action={endDebt.bind(null, tenant)}>
                    <input type="hidden" name="id" value={d.id} />
                    <button type="submit" name="status" value="stopped" className="danger">
                      Stop tracking it
                    </button>
                  </form>
                </div>
              </>
            ) : null}
          </details>
        ))}
        {data.edit ? (
          <details open={data.debts.length === 0}>
            <summary>Add a debt</summary>
            <form className="row" action={saveNewDebt.bind(null, tenant)} style={{ marginTop: 8 }}>
              <DebtFieldInputs business={data.business} />
              <button type="submit">Add debt</button>
            </form>
            <p className="muted">{data.business ? "Its required payment goes into your forecast. If the payment is already in your overhead, take it out there so it is not counted twice." : "Its required payment goes into your plan and your bills. If the payment is already one of your bills, stop that bill so it is not counted twice."}</p>
          </details>
        ) : (
          <p className="muted">Only an owner or editor can change debts.</p>
        )}
      </div>
    </>
  );
}

function PlanInputs({ order, extraCents }: { order: string; extraCents: bigint }) {
  return (
    <>
      <label>
        Pay first
        <select name="order" defaultValue={order}>
          <option value="smallest">Smallest balance</option>
          <option value="highest_rate">Highest rate</option>
        </select>
      </label>
      <label>
        Extra each month
        <input name="extra" inputMode="decimal" defaultValue={dollars(extraCents)} style={{ width: 120 }} />
      </label>
    </>
  );
}

/** The kinds for this account, plus the debt's own kind if it is not one of them. */
const kindsFor = (business: boolean, d?: DebtRow): [string, string][] => {
  const kinds = business ? BUSINESS_DEBTS : HOUSEHOLD_DEBTS;
  return d && !kinds.some(([k]) => k === d.kind) ? [...kinds, [d.kind, DEBT_LABEL[d.kind] ?? d.kind]] : kinds;
};

function DebtFieldInputs({ d, business }: { d?: DebtRow; business: boolean }) {
  return (
    <>
      <label>
        Name
        <input name="name" required maxLength={60} defaultValue={d?.name} placeholder={business ? "Truck loan" : "Visa"} />
      </label>
      <label>
        Kind
        <select name="kind" defaultValue={d?.kind ?? (business ? "business_loan" : "credit_card")}>
          {kindsFor(business, d).map(([k, t]) => (
            <option key={k} value={k}>
              {t}
            </option>
          ))}
        </select>
      </label>
      <label>
        You owe
        <input name="balance" required inputMode="decimal" defaultValue={d ? dollars(d.balanceCents) : undefined} placeholder="3,000.00" style={{ width: 130 }} />
      </label>
      <label>
        Yearly rate (%)
        <input name="rate" required inputMode="decimal" defaultValue={d ? percent(d.rateMilliPct) : undefined} placeholder="24.99" style={{ width: 110 }} />
      </label>
      <label>
        Required monthly payment
        <input name="minimum" required inputMode="decimal" defaultValue={d ? dollars(d.minimumCents) : undefined} placeholder="90.00" style={{ width: 130 }} />
      </label>
      <label>
        {d ? "First due date" : "Next due date"}
        <input name="due" type="date" required defaultValue={d?.dueOn} />
      </label>
      <label className="check">
        <input name="pastDue" type="checkbox" defaultChecked={d?.pastDue} /> Past due
      </label>
    </>
  );
}
