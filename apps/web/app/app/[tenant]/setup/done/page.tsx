import type { Metadata } from "next";
import { lateAtSetup, listBills, listDebts, listGoals, myWhys, openBudgets, setupState, debtFreeMonth, upcomingBills } from "@livingbudget/core";
import { longDate, monthName } from "@/lib/dates";
import { usd } from "@/lib/money";
import { inTenant, todayIn } from "@/lib/server";
import { WhyList } from "@/lib/why-list";
import { BusinessSetupDone } from "./business";

export const metadata: Metadata = { title: "Your plan is in place | Living Budget" };

/** What setup made, and the first three things to do about it. */
export default async function SetupDone({ params }: { params: Promise<{ tenant: string }> }) {
  const { tenant } = await params;
  const home = `/app/${tenant}`;
  if (await inTenant(tenant, async (tx) => (await tx`SELECT mode FROM tenants`)[0]!.mode === "business")) return <BusinessSetupDone tenant={tenant} />;
  const data = await inTenant(tenant, async (tx, c) => {
    const [t] = await tx`SELECT timezone FROM tenants`;
    const today = todayIn(t!.timezone as string);
    const bills = await listBills(tx, today);
    const debts = await listDebts(tx);
    const [n] = await tx`SELECT count(*)::int AS n FROM transactions`;
    return {
      state: await setupState(tx, c),
      budget: (await openBudgets(tx, today.slice(0, 7)))[0] ?? null,
      goals: (await listGoals(tx, today)).filter((g) => g.status === "active"),
      whys: await myWhys(tx, c),
      debts,
      upcoming: (await upcomingBills(tx, today, bills)).filter((u) => !u.paid && u.dueOn >= today),
      payoff: await debtFreeMonth(tx, today),
      forecast: c.features.has("payoff_forecast"),
      lateBills: await lateAtSetup(tx, c),
      transactions: Number(n!.n),
    };
  });
  if (data.state !== "done" || !data.budget) {
    return (
      <p>
        <a href={`${home}/setup`}>Set up your plan</a>
      </p>
    );
  }

  // Most pressing first; the first three that apply.
  const late = data.debts.find((d) => d.pastDue);
  const next = data.upcoming.find((u) => u.billId !== late?.billId);
  const goal = data.goals.find((g) => g.schedule);
  // Home, lights and the way to work come before cards and loans, even late ones.
  const todo = [
    data.lateBills.length ? <>Catch up on {data.lateBills.map((b) => `${b.name} (${usd(b.amountCents)})`).join(", ")} first.</> : null,
    next ? (
      <>
        Set aside {usd(next.amountCents)} for {next.name}, due {longDate(next.dueOn)}.
      </>
    ) : null,
    late ? <>Then make the {usd(late.minimumCents)} payment on {late.name}, which is past due.</> : null,
    data.transactions === 0 ? (
      <>
        <a href={`${home}/banks`}>Link a bank</a> or import a bank file, so real spending shows next to the plan.
      </>
    ) : null,
    goal ? (
      <>
        Move the first {usd(goal.schedule!.amountCents)} to {goal.name}, or set up an automatic transfer at your bank.
      </>
    ) : null,
    <>Spend a little of the money that is just for you, on purpose.</>,
    <>
      Read through <a href={`${home}/budget/${data.budget.id}`}>your budget</a> once and fix anything that looks off.
    </>,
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
          <li>
            <a href={`${home}/budget/${data.budget.id}`}>{data.budget.name}</a>
          </li>
          {data.goals.map((g) => (
            <li key={g.id}>
              <a href={`${home}/goals`}>{g.name}</a>: {usd(g.targetCents)}
              {g.targetDate ? ` by ${longDate(g.targetDate)}` : ""}
            </li>
          ))}
          {data.debts.length ? (
            <li>
              <a href={`${home}/debts`}>Your debts</a>
              {data.payoff ? `: paid off in ${monthName(data.payoff)} if you stay with the plan` : ""}
            </li>
          ) : null}
          <li>
            <a href={`${home}/forecast`}>{data.forecast ? "Your next 12 months" : "Your cash this month and next"}</a>
          </li>
        </ul>
      </div>
      <p>
        <a href={home}>Go to my budget home</a>
      </p>
    </>
  );
}
