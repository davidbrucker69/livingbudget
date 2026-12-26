import {
  booksMonths,
  businessCheck,
  businessStepsFor,
  BUSINESS_STEPS,
  canEditBudget,
  cleanBusinessStep,
  dateAfterMonths,
  openBusinessSetup,
  PAY_DAYS,
  setupPayoff,
  setupState,
  STARTER_OVERHEAD,
  type BusinessAnswers,
  type BusinessCheck,
  type BusinessStep,
} from "@livingbudget/core";
import { BusinessCashTable } from "@/lib/business-cash-table";
import { longDate, monthName } from "@/lib/dates";
import { ErrorNote } from "@/lib/error";
import { usd } from "@/lib/money";
import { inTenant, messageOf, todayIn } from "@/lib/server";
import { beginBusinessSetup, finishBusiness, loadBooksInSetup, takeBusinessFix } from "./business-actions";
import { toBusinessForm } from "./business-form-answers";
import { BusinessStepForm } from "./business-form";

export const BUSINESS_TITLE: Record<BusinessStep, { short: string; long: string }> = {
  situation: { short: "You", long: "What is going on in the business?" },
  goals: { short: "Goals", long: "What do you want to happen, and why?" },
  books: { short: "Books", long: "Start from your books, if you like" },
  sales: { short: "Sales", long: "What do you sell, and what does it cost to do?" },
  crew: { short: "Crew", long: "Who does the work?" },
  overhead: { short: "Overhead", long: "What does it cost to keep the doors open?" },
  owner: { short: "Your pay", long: "What does the business pay you?" },
  cash: { short: "Cash", long: "When does the money move?" },
  debts: { short: "Debts", long: "What does the business owe?" },
  changes: { short: "Changes", long: "What is about to change?" },
  check: { short: "Reality check", long: "Does it work?" },
  settings: { short: "Settings", long: "How should we help you keep it up?" },
  review: { short: "Finish", long: "Your plan" },
};
const tenths = (v: bigint) => `${v / 10n}.${v % 10n}%`;

export async function BusinessSetup({ tenant, q }: { tenant: string; q: { step?: string; error?: string; loaded?: string } }) {
  const home = `/app/${tenant}`;
  const data = await inTenant(tenant, async (tx, c) => {
    const [t] = await tx`SELECT timezone FROM tenants`;
    const today = todayIn(t!.timezone as string);
    const allowed = c.features.has("business_budget");
    const run = allowed ? await openBusinessSetup(tx, c) : null;
    return {
      today,
      caller: c,
      allowed,
      edit: canEditBudget(c),
      run,
      state: await setupState(tx, c),
      companies: await tx`SELECT id, name FROM legal_entities WHERE active ORDER BY created_at, name`,
      books: run?.answers.entity ? await booksMonths(tx, run.answers.entity, today) : 0,
    };
  });
  if (!data.edit || !data.allowed) {
    return (
      <>
        <h1>Set up your plan</h1>
        <p>
          {data.edit ? (
            <>
              A business plan needs a Business plan or its 30-day trial. <a href={`${home}/billing`}>See plans</a>
            </>
          ) : (
            "Only an owner or editor can set up this plan."
          )}
        </p>
        <p>
          <a href={home}>Back</a>
        </p>
      </>
    );
  }
  if (!data.run) {
    const again = data.state === "done";
    return (
      <>
        <h1>{again ? "Go through your setup again" : "Set up your business plan"}</h1>
        <ErrorNote error={q.error} />
        <div className="card">
          <p>
            {again
              ? "We start from the plan you have now. Change what is different and leave the rest."
              : "Answer a few questions and leave with a plan that pays you, a cash forecast and a clear first step."}
          </p>
          <ul>
            <li>About 20 minutes. Every step saves, so you can stop and come back.</li>
            <li>Type your own numbers, or load last year&apos;s profit and loss and start from that.</li>
            <li>Nothing in your plan changes until you finish.</li>
          </ul>
          <form action={beginBusinessSetup.bind(null, tenant)}>
            {data.companies.length > 1 ? (
              <label style={{ marginBottom: 12 }}>
                Which company?
                <select name="company">
                  {data.companies.map((e) => (
                    <option key={e.id as string} value={e.id as string}>
                      {e.name as string}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            <button type="submit">{again ? "Start from my current plan" : "Start"}</button>
          </form>
        </div>
        <p>
          <a href={home}>Back</a>
        </p>
      </>
    );
  }

  const a = data.run.answers;
  const steps = businessStepsFor(a);
  const step = ((BUSINESS_STEPS as readonly string[]).includes(q.step ?? "") && steps.includes(q.step as BusinessStep) ? q.step : data.run.step) as BusinessStep;
  const at = steps.indexOf(step);
  const to = (s: BusinessStep) => `${home}/setup?step=${s}`;
  const back = at > 0 ? to(steps[at - 1]!) : null;
  const next = steps[at + 1] ? to(steps[at + 1]!) : null;
  const check = step === "check" || step === "review" ? businessCheck(data.caller, a, data.today) : null;

  return (
    <>
      <p className="muted">
        Step {at + 1} of {steps.length} · <a href={home}>Save and finish later</a>
      </p>
      <h1>{BUSINESS_TITLE[step].long}</h1>
      <ol className="setup-steps" aria-label="Setup steps">
        {steps.map((s) => (
          <li key={s}>
            <a href={to(s)} aria-current={s === step ? "step" : undefined}>
              {BUSINESS_TITLE[s].short}
            </a>
          </li>
        ))}
      </ol>
      <ErrorNote error={q.error} />
      {a.booksFrom && ["sales", "crew", "overhead", "owner"].includes(step) ? (
        <p className="note">
          Started from your books, {monthName(a.booksFrom.from.slice(0, 7))} to {monthName(a.booksFrom.to.slice(0, 7))}. Look each one over and change what will be different this year.
        </p>
      ) : null}
      {step === "books" ? (
        <BooksStep tenant={tenant} a={a} months={data.books} loaded={q.loaded !== undefined} next={next!} back={back!} />
      ) : step === "check" ? (
        <CheckStep tenant={tenant} a={a} c={check!} today={data.today} next={next!} back={back!} to={to} several={data.companies.length > 1} />
      ) : step === "review" ? (
        <Review tenant={tenant} a={a} c={check!} payoff={setupPayoff(data.caller, a, data.today)} missing={missing(a, data.today, check!)} back={back!} to={to} />
      ) : (
        <BusinessStepForm
          key={step}
          tenant={tenant}
          step={step}
          answers={toBusinessForm(a)}
          back={back}
          choices={{ starterOverhead: STARTER_OVERHEAD, payDays: PAY_DAYS, reminders: data.caller.features.has("alerts"), checkups: data.caller.features.has("scheduled_reviews"), companyFixed: a.entity !== null }}
        />
      )}
    </>
  );
}

/** The first step that still needs an answer before the plan can be written. */
function missing(a: BusinessAnswers, today: string, c: BusinessCheck): { step: BusinessStep; why: string } | null {
  for (const s of businessStepsFor(a)) {
    try {
      cleanBusinessStep(s, a, today);
    } catch (e) {
      return { step: s, why: messageOf(e) };
    }
  }
  return c.reality.fits || a.keepAnyway ? null : { step: "check", why: "The plan spends more than it brings in." };
}

function BooksStep({ tenant, a, months, loaded, next, back }: { tenant: string; a: BusinessAnswers; months: number; loaded: boolean; next: string; back: string }) {
  const range = a.booksFrom ? `${monthName(a.booksFrom.from.slice(0, 7))} to ${monthName(a.booksFrom.to.slice(0, 7))}` : "";
  return (
    <>
      {a.booksFrom ? (
        <p className="note">Your books are loaded, {range}. The next steps are filled in wherever they were blank. Check each one as you go.</p>
      ) : loaded || months > 0 ? (
        <p className="note">
          {months < 12
            ? `Your books are loaded, with ${months} of the last 12 months in them. It takes all 12 to fill in a year, so load a longer report or type the numbers yourself. Checkups will still read what is there.`
            : "Your books are loaded. Nothing was blank, so your numbers stay as you typed them."}
        </p>
      ) : null}
      <div className="card">
        <p>Export a profit and loss by month from your accounting software (CSV or Excel), covering the last 12 full months. We fill in sales, costs, overhead and your pay from it, and you change anything that is off.</p>
        <form className="stack" action={loadBooksInSetup.bind(null, tenant)}>
          <label>
            Profit and loss by month
            <input name="file" type="file" accept=".csv,.xlsx" required />
          </label>
          <button type="submit" className={a.booksFrom ? "plain" : undefined}>
            {a.booksFrom ? "Load another file" : "Load my books"}
          </button>
        </form>
        <p className="muted">Only sums by account and month are read. No books yet? Go on and type your best guess.</p>
      </div>
      <div className="row setup-nav">
        <a className="btn-open-budget" href={next}>
          {a.booksFrom ? "Continue" : "I will type my numbers"}
        </a>
        <a href={back}>Back</a>
      </div>
    </>
  );
}

/** The year at the top, then what is left of it each month on average. */
function PlanTable({ c }: { c: BusinessCheck }) {
  const t = c.totals;
  const m = c.monthly;
  const costs: [string, bigint, bigint][] = [
    ["Job costs", t.jobCostsCents, m.jobCostsCents],
    ["Payroll", t.crewCents, m.crewCents],
    ["Overhead", t.overheadCents, m.overheadCents],
    ["Your pay", t.ownerCents, m.ownerCents],
  ];
  const after: [string, bigint][] = [
    ["Income taxes", m.taxCents],
    ["Required debt payments", m.debtMinimumsCents],
    ...c.goals.map((g): [string, bigint] => [g.name, g.monthlyCents]),
    ["Extra debt payment", m.extraCents],
  ];
  const profitMonth = m.salesCents - m.jobCostsCents - m.crewCents - m.overheadCents - m.ownerCents;
  return (
    <table>
      <thead>
        <tr>
          <td />
          <th className="num">A year</th>
          <th className="num">A month, on average</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Sales</td>
          <td className="num">{usd(t.salesCents)}</td>
          <td className="num">{usd(m.salesCents)}</td>
        </tr>
        {costs
          .filter(([name, v]) => v > 0n || name === "Your pay")
          .map(([name, yearly, monthly]) => (
            <tr key={name}>
              <td>{name}</td>
              <td className="num">{usd(-yearly)}</td>
              <td className="num">{usd(-monthly)}</td>
            </tr>
          ))}
        <tr>
          <td>
            <strong>Profit{t.marginPercent ? ` (${t.marginPercent}% of sales)` : ""}</strong>
          </td>
          <td className="num">
            <strong>{usd(t.profitCents)}</strong>
          </td>
          <td className="num">
            <strong>{usd(profitMonth)}</strong>
          </td>
        </tr>
        {after
          .filter(([, v]) => v > 0n)
          .map(([name, v]) => (
            <tr key={name}>
              <td>{name}</td>
              <td />
              <td className="num">{usd(-v)}</td>
            </tr>
          ))}
        <tr>
          <td>
            <strong>Left each month</strong>
          </td>
          <td />
          <td className={`num ${c.reality.leftCents < 0n ? "bad" : "good"}`}>
            <strong>{usd(c.reality.leftCents)}</strong>
          </td>
        </tr>
      </tbody>
    </table>
  );
}

function CashNote({ a, c }: { a: BusinessAnswers; c: BusinessCheck }) {
  const short = c.forecast.find((m) => m.short)?.short;
  const last = c.forecast.at(-1)!;
  return (
    <>
      {a.cash === null ? <p className="note">You left out the cash you have today, so this starts at $0.00. Add it on the Cash step for a truer picture.</p> : null}
      {short ? (
        <p className="note">
          Cash could run short around <strong>{longDate(short.on)}</strong>
          {short.because ? `, when ${short.because} is due` : ""}. The lowest point is {usd(c.low.cents)} on {longDate(c.low.on)}.
          {c.sooner && c.sooner.lowCents > c.low.cents ? ` If customers paid ${c.sooner.days === 0 ? "right away" : `in about ${c.sooner.days} days`}, the lowest point would be ${usd(c.sooner.lowCents)}.` : ""}
        </p>
      ) : (
        <p className="note">
          Cash stays above zero through {monthName(last.month)}. The lowest point is {usd(c.low.cents)} on {longDate(c.low.on)}.
        </p>
      )}
    </>
  );
}

function CheckStep({ tenant, a, c, today, next, back, to, several }: { tenant: string; a: BusinessAnswers; c: BusinessCheck; today: string; next: string; back: string; to: (s: BusinessStep) => string; several: boolean }) {
  const r = c.reality;
  const short = -r.leftCents;
  const act = takeBusinessFix.bind(null, tenant);
  const goal = (id: string) => a.goals.find((g) => g.key === id)!;
  const options = r.fits ? [] : r.options.filter((o) => o.laterMonths || o.smallerRemainingCents);
  const extra = BigInt(a.extra);
  const cashShort = c.forecast.some((m) => m.short);
  if (!a.divisions.length) {
    return (
      <p className="note">
        Add what you sell first, and this shows whether the plan works. <a href={to("sales")}>Go to Sales</a>
      </p>
    );
  }
  return (
    <>
      <div className="card">
        <h2 style={{ marginTop: 0 }}>The year</h2>
        <PlanTable c={c} />
      </div>
      {several ? <p className="muted">This checks {a.company} alone, against every debt and goal on the account.</p> : null}
      {r.fits ? (
        <p className="note">
          {cashShort ? "The year works, but cash runs short along the way. " : "It works. "}
          {r.leftCents === 0n ? "Every cost, your pay, your debts and your goals are covered, right to the dollar." : `Every cost, your pay, your debts and your goals are covered, with ${usd(r.leftCents)} a month to spare on average.`}
          {cashShort ? " Look at the months below before you go on: getting paid sooner, a later start for a goal, or a cushion saved in the busy months can carry the slow ones." : ""}
        </p>
      ) : (
        <p className="note">
          This asks for {usd(short)} a month more than sales bring in. {r.leftBeforeGoalsCents < 0n ? "Better to see it here than in the bank account. " : "It works before goals and extra payments, so this is about pace. "}Pick what makes sense for you.
        </p>
      )}
      {!r.fits && c.riseToFit ? (
        <div className="card">
          <h3>Prices</h3>
          <p>
            Selling the same work for {tenths(c.riseToFit)} more would cover it.
          </p>
          <form action={act}>
            <button type="submit" name="how" value="prices" className="plain">
              Plan on prices {tenths(c.riseToFit)} higher
            </button>
          </form>
          <p className="muted">
            This raises planned sales and leaves costs alone. Only you know if customers will go along with it. More work at today&apos;s prices is the other way: change <a href={to("sales")}>sales</a> and what that work costs together.
          </p>
        </div>
      ) : null}
      {r.fits && c.riseToTarget ? (
        <div className="card">
          <h3>To keep {a.targetMargin}%</h3>
          <p>
            The plan keeps {c.totals.marginPercent}% of sales. Prices {tenths(c.riseToTarget)} higher on the same work would reach {a.targetMargin}%.
          </p>
          <form action={act}>
            <button type="submit" name="how" value="target" className="plain">
              Plan on prices {tenths(c.riseToTarget)} higher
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
                {x.id}: {usd(x.fromCents)} to {usd(x.toCents)} a month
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
      {options.map((o) => {
        const g = goal(o.id);
        return (
          <div className="card" key={o.id}>
            <h3>{g.name}</h3>
            <p className="muted">
              {usd(BigInt(g.target))} by {longDate(g.date)} takes {usd(o.monthlyCents)} a month.
            </p>
            <div className="row">
              {(["later", "smaller"] as const).map((how) =>
                (how === "later" ? o.laterMonths : o.smallerRemainingCents) ? (
                  <form action={act} key={how}>
                    <input type="hidden" name="goal" value={o.id} />
                    <button type="submit" name="how" value={how} className="plain">
                      {how === "later" ? `Give it until ${monthName(dateAfterMonths(today, o.laterMonths!).slice(0, 7))}` : `Aim for ${usd(BigInt(g.saved) + o.smallerRemainingCents!)} by the same date`}
                    </button>
                  </form>
                ) : null,
              )}
            </div>
          </div>
        );
      })}
      {!r.fits && extra > 0n && extra >= short ? (
        <div className="card">
          <h3>Extra toward debt</h3>
          <form action={act}>
            <button type="submit" name="how" value="extra" className="plain">
              Put {usd(r.extraThatFitsCents)} extra a month toward debt instead of {usd(extra)}
            </button>
          </form>
        </div>
      ) : null}
      {!r.fits ? (
        <div className="card">
          <h3>Change something else</h3>
          <p>
            <a href={to("sales")}>Sales</a> · <a href={to("crew")}>Crew</a> · <a href={to("overhead")}>Overhead</a> · <a href={to("debts")}>Debts</a> · <a href={to("goals")}>Goals</a>
          </p>
          <form action={act}>
            <button type="submit" name="how" value="keep" className="plain">
              Keep it as it is for now
            </button>
          </form>
          <p className="muted">You can keep a plan that is over and come back to it. The cash below shows when it would bite.</p>
        </div>
      ) : null}
      <div className="card">
        <h2 style={{ marginTop: 0 }}>Cash, month by month</h2>
        <CashNote a={a} c={c} />
        <BusinessCashTable rows={c.forecast} />
        <p className="muted">
          An estimate from your answers. To change it: <a href={to("cash")}>when money moves</a>
          {a.changes.length ? (
            <>
              {" "}
              or <a href={to("changes")}>what is about to change</a>
            </>
          ) : null}
          .
        </p>
      </div>
      <div className="row setup-nav">
        {r.fits ? (
          <a className="btn-open-budget" href={next}>
            Continue
          </a>
        ) : null}
        <a href={back}>Back</a>
      </div>
    </>
  );
}

function Review({ tenant, a, c, payoff, missing, back, to }: { tenant: string; a: BusinessAnswers; c: BusinessCheck; payoff: ReturnType<typeof setupPayoff>; missing: { step: BusinessStep; why: string } | null; back: string; to: (s: BusinessStep) => string }) {
  const saved = payoff?.interestSavedCents ?? 0n;
  return (
    <>
      <div className="card">
        <h2 style={{ marginTop: 0 }}>{a.company}</h2>
        <PlanTable c={c} />
      </div>
      <div className="card">
        <h2 style={{ marginTop: 0 }}>Cash</h2>
        <CashNote a={a} c={c} />
      </div>
      {payoff ? (
        <div className="card">
          <h2 style={{ marginTop: 0 }}>Debt payoff</h2>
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
          One more thing: {missing.why} <a href={to(missing.step)}>Go to {BUSINESS_TITLE[missing.step].short}</a>
        </p>
      ) : (
        <form action={finishBusiness.bind(null, tenant)}>
          <button type="submit">Put this plan in place</button>
          <p className="muted">This writes your sales, costs, overhead, debts and goals. You can change any of it later.</p>
        </form>
      )}
      <p>
        <a href={back}>Back</a>
      </p>
    </>
  );
}
