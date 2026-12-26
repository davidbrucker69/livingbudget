import type { Metadata } from "next";
import {
  billMonthly,
  canEditBudget,
  cleanStep,
  dateAfterMonths,
  EXTRA_CATEGORY,
  incomeMonthly,
  openSetup,
  PERSONAL_LINE,
  SETUP_STEPS,
  setupPayoff,
  setupState,
  setupTotals,
  STARTER_BILLS,
  STARTER_SPENDING,
  stepsFor,
  type SetupAnswers,
  type SetupStep,
} from "@livingbudget/core";
import { monthName, longDate } from "@/lib/dates";
import { ErrorNote } from "@/lib/error";
import { usd } from "@/lib/money";
import { inTenant, messageOf, todayIn } from "@/lib/server";
import { beginSetup, finish, takeFix } from "./actions";
import { BUSINESS_TITLE, BusinessSetup } from "./business";
import { toForm } from "./form-answers";
import { StepForm } from "./step-form";

const TITLE: Record<SetupStep, { short: string; long: string }> = {
  situation: { short: "You", long: "What is going on right now?" },
  goals: { short: "Goals", long: "What do you want to happen, and why?" },
  income: { short: "Pay", long: "What comes in?" },
  bills: { short: "Bills", long: "What has to be paid?" },
  spending: { short: "Spending", long: "What do you spend on everything else?" },
  personal: { short: "For you", long: "Money for you" },
  debts: { short: "Debts", long: "What do you owe?" },
  changes: { short: "Changes", long: "What is about to change?" },
  check: { short: "Reality check", long: "Does it all fit?" },
  settings: { short: "Settings", long: "How should we help you keep it up?" },
  review: { short: "Finish", long: "Your plan" },
};

/** Each step names itself, so the tab, the history and a screen reader say where you are. */
export async function generateMetadata({ searchParams }: { searchParams: Promise<{ step?: string }> }): Promise<Metadata> {
  const { step } = await searchParams;
  const names: Record<string, { short: string }> = { ...BUSINESS_TITLE, ...TITLE };
  const name = typeof step === "string" && Object.hasOwn(names, step) ? names[step]!.short : null;
  return { title: `${name ? `${name}: set` : "Set"} up your plan | Living Budget` };
}

export default async function SetupPage({ params, searchParams }: { params: Promise<{ tenant: string }>; searchParams: Promise<{ step?: string; error?: string; loaded?: string }> }) {
  const { tenant } = await params;
  const q = await searchParams;
  const mode = await inTenant(tenant, async (tx) => (await tx`SELECT mode FROM tenants`)[0]!.mode as string);
  if (mode === "business") return <BusinessSetup tenant={tenant} q={q} />;
  const data = await inTenant(tenant, async (tx, c) => {
    const [t] = await tx`SELECT timezone FROM tenants`;
    const today = todayIn(t!.timezone as string);
    const run = await openSetup(tx, c);
    return {
      today,
      caller: c,
      edit: canEditBudget(c),
      run,
      state: await setupState(tx, c),
      totals: run ? await setupTotals(tx, run.answers, today) : null,
    };
  });
  const home = `/app/${tenant}`;

  if (!data.edit) {
    return (
      <>
        <h1>Set up your plan</h1>
        <p>Only an owner or editor can set up this budget.</p>
        <p>
          <a href={home}>Back</a>
        </p>
      </>
    );
  }
  if (!data.run || !data.totals) {
    return (
      <>
        <h1>{data.state === "done" ? "Go through your setup again" : "Set up your plan"}</h1>
        <ErrorNote error={q.error} />
        <div className="card">
          <p>
            {data.state === "done"
              ? "We start from the plan you have now. Change what is different and leave the rest."
              : "Answer a few questions and leave with a budget, a payoff plan and a clear first step. Goals you can really reach, and money left for you."}
          </p>
          <ul>
            <li>About 15 minutes. Every step saves, so you can stop and come back.</li>
            <li>Guesses are fine. You type every amount, and nothing is filled in for you.</li>
            <li>Nothing in your budget changes until you finish.</li>
          </ul>
          <form action={beginSetup.bind(null, tenant)}>
            <button type="submit">{data.state === "done" ? "Start from my current plan" : "Start"}</button>
          </form>
        </div>
        <p>
          <a href={home}>Back</a>
        </p>
      </>
    );
  }

  const a = data.run.answers;
  const steps = stepsFor(a);
  const step = ((SETUP_STEPS as readonly string[]).includes(q.step ?? "") && steps.includes(q.step as SetupStep) ? q.step : data.run.step) as SetupStep;
  const at = steps.indexOf(step);
  const to = (s: SetupStep) => `${home}/setup?step=${s}`;
  const back = at > 0 ? to(steps[at - 1]!) : null;

  return (
    <>
      <p className="muted">
        Step {at + 1} of {steps.length} · <a href={home}>Save and finish later</a>
      </p>
      <h1>{TITLE[step].long}</h1>
      <ol className="setup-steps" aria-label="Setup steps">
        {steps.map((s) => (
          <li key={s}>
            <a href={to(s)} aria-current={s === step ? "step" : undefined}>
              {TITLE[s].short}
            </a>
          </li>
        ))}
      </ol>
      <ErrorNote error={q.error} />
      {step === "check" ? (
        <CheckStep tenant={tenant} a={a} totals={data.totals} today={data.today} next={to("settings")} back={back!} to={to} />
      ) : step === "review" ? (
        <Review tenant={tenant} a={a} totals={data.totals} payoff={setupPayoff(data.caller, a, data.today)} missing={missing(a, data.today, data.totals.reality.fits)} back={back!} to={to} />
      ) : (
        <StepForm
          key={step}
          tenant={tenant}
          step={step}
          answers={toForm(a)}
          back={back}
          choices={{ starterBills: STARTER_BILLS, starterSpending: STARTER_SPENDING, reminders: data.caller.features.has("alerts"), checkups: data.caller.features.has("scheduled_reviews"), fullForecast: data.caller.features.has("payoff_forecast"), sharing: data.caller.features.has("shared_members") }}
        />
      )}
    </>
  );
}

type Totals = Awaited<ReturnType<typeof setupTotals>>;

/** The first step that still needs an answer before the plan can be written. */
function missing(a: SetupAnswers, today: string, fits: boolean): { step: SetupStep; why: string } | null {
  for (const s of stepsFor(a)) {
    try {
      cleanStep(s, a, today);
    } catch (e) {
      return { step: s, why: messageOf(e) };
    }
  }
  return fits || a.keepAnyway ? null : { step: "check", why: "The plan does not fit your pay yet." };
}

function MonthTable({ a, t }: { a: SetupAnswers; t: Totals }) {
  const extra = BigInt(a.extra);
  const rows: [string, bigint][] = [
    ["Bills", t.billsCents],
    ["Required debt payments", t.debtMinimumsCents],
    ["Everyday spending", t.spendingCents],
    [PERSONAL_LINE, t.personalCents],
    ["Other savings already in your plan", t.otherCents],
    ...t.goals.map((g): [string, bigint] => [g.name, g.monthlyCents]),
    [EXTRA_CATEGORY, extra],
  ];
  return (
    <table>
      <tbody>
        <tr>
          <td>Coming in</td>
          <td className="num">{usd(t.incomeCents)}</td>
        </tr>
        {rows
          .filter(([, v]) => v > 0n)
          .map(([name, v]) => (
            <tr key={name}>
              <td>{name}</td>
              <td className="num">{usd(-v)}</td>
            </tr>
          ))}
        <tr>
          <td>
            <strong>Left each month</strong>
          </td>
          <td className={`num ${t.reality.leftCents < 0n ? "bad" : "good"}`}>
            <strong>{usd(t.reality.leftCents)}</strong>
          </td>
        </tr>
      </tbody>
    </table>
  );
}

function CheckStep({ tenant, a, totals: t, today, next, back, to }: { tenant: string; a: SetupAnswers; totals: Totals; today: string; next: string; back: string; to: (s: SetupStep) => string }) {
  const r = t.reality;
  const short = -r.leftCents;
  const act = takeFix.bind(null, tenant);
  const goal = (id: string) => a.goals.find((g) => g.key === id)!;
  const extra = BigInt(a.extra);
  const options = r.fits ? [] : r.options.filter((o) => o.laterMonths || o.smallerRemainingCents);
  const extraHelps = !r.fits && extra > 0n && extra >= short;
  return (
    <>
      <div className="card">
        <h2>A normal month</h2>
        <MonthTable a={a} t={t} />
      </div>
      {t.usualMoreCents > 0n ? (
        <p className="note">
          This is your lowest month. A usual one brings {usd(t.usualMoreCents)} more, which would leave {usd(r.leftCents + t.usualMoreCents)}. Put some of a good month aside for a slow one.
        </p>
      ) : null}
      {t.aheadCents !== 0n ? (
        <p className="muted">
          Not counted above: the monthly changes you listed, {usd(t.aheadCents < 0n ? -t.aheadCents : t.aheadCents)} a month {t.aheadCents < 0n ? "going out" : "coming in"} once they have started.{" "}
          {r.leftCents >= 0n && r.leftCents + t.aheadCents < 0n ? `From then on this plan would be ${usd(-(r.leftCents + t.aheadCents))} a month over, so plan to go through it again before then.` : ""}
        </p>
      ) : null}
      {r.fits ? (
        <>
          <p className="note">{r.leftCents === 0n ? "It fits, right to the dollar." : `It fits, with ${usd(r.leftCents)} to spare each month.`}</p>
          {r.leftCents > 0n ? (
            <p className="muted">
              Keep it as a cushion, or give some of it a job: <a href={to("goals")}>a goal</a>
              {a.debts.length ? (
                <>
                  {" "}
                  or <a href={to("debts")}>an extra debt payment</a>
                </>
              ) : null}
              .
            </p>
          ) : null}
          <div className="row setup-nav">
            <a className="btn-open-budget" href={next}>
              Continue
            </a>
            <a href={back}>Back</a>
          </div>
        </>
      ) : (
        <>
          <p className="note">
            This asks for {usd(short)} a month more than comes in.{" "}
            {r.leftBeforeGoalsCents < 0n
              ? `Before any goals, bills and spending are already ${usd(-r.leftBeforeGoalsCents)} over. That is good to know, and it is a place to start.`
              : "That is fixable. Pick what works for you."}
          </p>
          {options.map((o) => {
            const g = goal(o.id);
            return (
              <div className="card" key={o.id}>
                <h3>{g.name}</h3>
                <p className="muted">
                  {usd(BigInt(g.target))} by {longDate(g.date)} takes {usd(o.monthlyCents)} a month.
                </p>
                <div className="row">
                  {o.laterMonths ? (
                    <form action={act}>
                      <input type="hidden" name="goal" value={o.id} />
                      <button type="submit" name="how" value="later" className="plain">
                        Give it until {monthName(dateAfterMonths(today, o.laterMonths).slice(0, 7))}
                      </button>
                    </form>
                  ) : null}
                  {o.smallerRemainingCents ? (
                    <form action={act}>
                      <input type="hidden" name="goal" value={o.id} />
                      <button type="submit" name="how" value="smaller" className="plain">
                        Aim for {usd(BigInt(g.saved) + o.smallerRemainingCents)} by the same date
                      </button>
                    </form>
                  ) : null}
                </div>
              </div>
            );
          })}
          {extraHelps ? (
            <div className="card">
              <h3>Extra toward debt</h3>
              <form action={act}>
                <button type="submit" name="how" value="extra" className="plain">
                  Put {usd(r.extraThatFitsCents)} extra a month toward debt instead of {usd(extra)}
                </button>
              </form>
            </div>
          ) : null}
          {r.trims.length ? (
            <div className="card">
              <h3>Trim what you said could shrink</h3>
              <ul>
                {r.trims.map((x) => (
                  <li key={x.id}>
                    {x.id}: {usd(x.fromCents)} to {usd(x.toCents)}
                  </li>
                ))}
              </ul>
              {r.trimsCover ? null : <p className="muted">This helps but does not cover all of it.</p>}
              <form action={act}>
                <button type="submit" name="how" value="trims" className="plain">
                  Use these amounts
                </button>
              </form>
            </div>
          ) : null}
          <div className="card">
            <h3>Change something else</h3>
            <p>
              <a href={to("goals")}>Goals</a> · <a href={to("income")}>Pay</a> · <a href={to("bills")}>Bills</a> · <a href={to("spending")}>Spending</a> · <a href={to("debts")}>Debts</a>
            </p>
            <form action={act}>
              <button type="submit" name="how" value="keep" className="plain">
                Keep it as it is for now
              </button>
            </form>
            <p className="muted">You can keep a plan that is over and come back to it. The forecast will show when money runs short, so you can see it coming.</p>
          </div>
          <p>
            <a href={back}>Back</a>
          </p>
        </>
      )}
    </>
  );
}

function Review({
  tenant,
  a,
  totals,
  payoff,
  missing,
  back,
  to,
}: {
  tenant: string;
  a: SetupAnswers;
  totals: Totals;
  payoff: ReturnType<typeof setupPayoff>;
  missing: { step: SetupStep; why: string } | null;
  back: string;
  to: (s: SetupStep) => string;
}) {
  const names = [...a.incomes.map((s) => ({ name: s.name, cents: incomeMonthly(s) })), ...a.bills.map((b) => ({ name: b.name, cents: billMonthly(b) })), ...a.spending.map((s) => ({ name: s.name, cents: BigInt(s.amount) }))];
  const saved = payoff?.interestSavedCents ?? 0n;
  return (
    <>
      <div className="card">
        <h2>A normal month</h2>
        <MonthTable a={a} t={totals} />
        <details style={{ marginTop: 10 }}>
          <summary>Every line</summary>
          <table>
            <tbody>
              {names.map((n) => (
                <tr key={n.name}>
                  <td>{n.name}</td>
                  <td className="num">{usd(n.cents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted">Pay and bills that do not come monthly are shown as a monthly average.</p>
        </details>
      </div>
      {payoff ? (
        <div className="card">
          <h2>Debt payoff</h2>
          <p>
            {payoff.payoffMonth ? (
              <>
                Debt free in <strong>{monthName(payoff.payoffMonth)}</strong>
                {saved > 0n ? `, with about ${usd(saved)} less interest than paying only the minimums` : ""}. This is an estimate.
              </>
            ) : (
              "At these payments the balance does not go down to zero. It takes more than the required payments to bring it down."
            )}
          </p>
        </div>
      ) : null}
      {missing ? (
        <p className="note">
          One more thing: {missing.why} <a href={to(missing.step)}>Go to {TITLE[missing.step].short}</a>
        </p>
      ) : (
        <form action={finish.bind(null, tenant)}>
          <button type="submit">Put this plan in place</button>
          <p className="muted">This writes your budget, bills, debts and goals. You can change any of it later.</p>
        </form>
      )}
      <p>
        <a href={back}>Back</a>
      </p>
    </>
  );
}
