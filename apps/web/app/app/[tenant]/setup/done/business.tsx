import { businessCashPlans, businessForecastView, debtFreeMonth, listDebts, listGoals, myWhys, setupState } from "@livingbudget/core";
import { longDate, monthName } from "@/lib/dates";
import { usd } from "@/lib/money";
import { inTenant, todayIn } from "@/lib/server";
import { WhyList } from "@/lib/why-list";

/** What a business setup made, and the first three things to do about it. */
export async function BusinessSetupDone({ tenant }: { tenant: string }) {
  const home = `/app/${tenant}`;
  const data = await inTenant(tenant, async (tx, c) => {
    const [t] = await tx`SELECT timezone FROM tenants`;
    const today = todayIn(t!.timezone as string);
    const plans = await businessCashPlans(tx);
    if ((await setupState(tx, c)) !== "done" || !plans.length || !c.features.has("business_budget")) return null;
    const [n] = await tx`SELECT count(*)::int AS n FROM ledger_accounts`;
    return {
      plans,
      goals: (await listGoals(tx, today)).filter((g) => g.status === "active"),
      whys: await myWhys(tx, c),
      debts: await listDebts(tx),
      payoff: await debtFreeMonth(tx, today),
      cash: await businessForecastView(tx, c, today),
      books: Number(n!.n) > 0,
    };
  });
  if (!data) {
    return (
      <p>
        <a href={`${home}/setup`}>Set up your plan</a>
      </p>
    );
  }
  const { cash } = data;
  const late = data.debts.find((d) => d.pastDue);
  const short = cash.plan.find((m) => m.short)?.short;
  const goal = data.goals.find((g) => g.schedule);
  // Most pressing first; the first three that apply.
  const todo = [
    short ? (
      <>
        Look at <a href={`${home}/forecast`}>{longDate(short.on)}</a>, when cash could run short, and decide what could move before then.
      </>
    ) : null,
    late ? <>Make the {usd(late.minimumCents)} payment on {late.name}, which is past due.</> : null,
    cash.cash ? null : (
      <>
        Add <a href={`${home}/forecast`}>the cash you have today</a>, so the forecast starts in the right place.
      </>
    ),
    data.books ? null : (
      <>
        <a href={`${home}/books`}>Load your profit and loss by month</a>, so checkups can compare the plan with what really happened.
      </>
    ),
    goal ? (
      <>
        Move the first {usd(goal.schedule!.amountCents)} to {goal.name}, or set up an automatic transfer at your bank.
      </>
    ) : null,
    <>Put your own pay on the calendar, the same as payroll.</>,
    <>
      Update your cash on the <a href={`${home}/forecast`}>forecast</a> once a week. It takes a minute.
    </>,
    <>Read through your plan once and fix anything that looks off.</>,
  ]
    .filter(Boolean)
    .slice(0, 3);

  return (
    <>
      <h1>Your plan is in place</h1>
      <WhyList whys={data.whys} />
      <div className="card">
        <h2>Three things to do this week</h2>
        <ol>
          {todo.map((x, i) => (
            <li key={i} style={{ marginBottom: 6 }}>
              {x}
            </li>
          ))}
        </ol>
      </div>
      <div className="card">
        <h2>What you have now</h2>
        <ul>
          {data.plans.map((p) => (
            <li key={p.budgetId}>
              <a href={`${home}/plan/${p.budgetId}`}>The plan for {p.company}</a>
            </li>
          ))}
          <li>
            <a href={`${home}/forecast`}>{cash.full ? "Your cash for the next 12 months" : "Your cash this month and next"}</a>
          </li>
          {data.debts.length ? (
            <li>
              <a href={`${home}/debts`}>Your debts</a>
              {data.payoff ? `: paid off in ${monthName(data.payoff)} if you stay with the plan` : ""}
            </li>
          ) : null}
          {data.goals.map((g) => (
            <li key={g.id}>
              <a href={`${home}/goals`}>{g.name}</a>: {usd(g.targetCents)}
              {g.targetDate ? ` by ${longDate(g.targetDate)}` : ""}
            </li>
          ))}
        </ul>
      </div>
      <p>
        <a href={home}>Go to my business home</a>
      </p>
    </>
  );
}
