import type { ReactNode } from "react";
import type { AdminIncome, IncomePlan } from "@livingbudget/core";
import { formatUsd } from "@livingbudget/money";
import { stripeCustomerUrl, stripeUrl } from "@/lib/admin";
import { setGoalAction } from "./actions";
import type { Dial } from "../components/dials";

// The four dials on the admin Overview and the card behind each one. All numbers come from
// adminIncome; nothing is worked out here but percentages.

const usd = (c: bigint) => formatUsd(c, true);
const signed = (c: bigint) => (c > 0n ? `+${usd(c)}` : usd(c));
const signedN = (n: number) => (n > 0 ? `+${n}` : String(n));
/** A whole percent, rounded down so a dial never says 100% early; anything above zero shows at least 1. */
const percent = (part: bigint | number, whole: bigint | number): number => {
  const [p, w] = [BigInt(part), BigInt(whole)];
  if (p <= 0n || w <= 0n) return 0;
  return Math.max(1, Number((p * 100n) / w));
};

const PLAN: Record<IncomePlan, string> = {
  personal_paid: "Personal",
  extra: "Extra bank accounts",
  business_paid: "Business",
  business_multi: "Multi-Entity",
  plugin_pro: "WordPress Pro",
  other: "Other",
};

const monthName = (ym: string, month: "long" | "short") => new Intl.DateTimeFormat("en-US", { month, timeZone: "UTC" }).format(new Date(`${ym}-01T00:00:00Z`));
const day = (d: Date) => new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "America/Chicago" }).format(d);

export function incomeDials(i: AdminIncome): Dial[] {
  const { monthly: m, collected: c, trials: t, signups: s } = i;
  const lastMonth = monthName(m.months.at(-2)!.month, "long");
  const abs = m.changeCents < 0n ? -m.changeCents : m.changeCents;
  const goalPercent = m.goalCents ? percent(m.cents, m.goalCents) : null;
  const duePercent = c.dueCents > 0n ? percent(c.cents, c.dueCents) : null;
  const signupPercent = s.goal ? percent(s.total, s.goal) : null;
  const stayed = t.ended ? percent(t.stayed, t.ended) : null;
  return [
    {
      id: "income",
      name: "Monthly income",
      percent: goalPercent,
      value: usd(m.cents),
      of: m.goalCents ? `${goalPercent}% of ${usd(m.goalCents)} goal` : "No goal set",
      note: m.changeCents ? `${m.changeCents > 0n ? "Up" : "Down"} ${usd(abs)} since ${lastMonth}` : `${m.customers} paying customer${m.customers === 1 ? "" : "s"}`,
      card: <MonthlyCard i={i} lastMonth={lastMonth} />,
    },
    {
      id: "collected",
      name: "Collected this month",
      percent: duePercent,
      value: usd(c.cents),
      of: duePercent === null ? "Nothing due yet" : `${duePercent}% of ${usd(c.dueCents)} due`,
      note: c.failed.length ? `${c.failed.length} payment${c.failed.length === 1 ? "" : "s"} failed` : c.payments ? `${c.payments} payment${c.payments === 1 ? "" : "s"}` : "No payments yet",
      card: <CollectedCard i={i} />,
    },
    {
      id: "trials",
      name: "Trials that stayed",
      percent: stayed,
      value: stayed === null ? "0" : `${stayed}%`,
      of: stayed === null ? "No trials ended yet" : `${t.stayed} of ${t.ended} became paying`,
      note: `${t.onTrial} on trial now`,
      card: <TrialsCard i={i} />,
    },
    {
      id: "signups",
      name: "Signups",
      percent: signupPercent,
      value: s.total.toLocaleString("en-US"),
      of: s.goal ? `${signupPercent}% of ${s.goal.toLocaleString("en-US")} goal` : "No goal set",
      note: "Last 4 weeks",
      card: <SignupsCard i={i} />,
    },
  ];
}

function Head({ title, big, sub, children }: { title: string; big: string; sub: string; children?: ReactNode }) {
  return (
    <div className="dial-head">
      <div>
        <h2>{title}</h2>
        <strong>{big}</strong>
        <span className="muted">{sub}</span>
      </div>
      <div className="dial-links">{children}</div>
    </div>
  );
}

function Goal({ goal, value, label }: { goal: "monthly_income" | "signups"; value: string; label: string }) {
  return (
    <details className="dial-goal">
      <summary>{value ? "Change goal" : "Set a goal"}</summary>
      <form action={setGoalAction.bind(null, goal)}>
        <label>
          {label}
          <input name="goal" defaultValue={value} inputMode={goal === "signups" ? "numeric" : "decimal"} maxLength={14} autoComplete="off" />
        </label>
        <button type="submit">Save</button>
      </form>
    </details>
  );
}

/** A small table: the first column names the row, the rest are numbers. The last row may be a total. */
function Rows({ head, rows, total }: { head: string[]; rows: ReactNode[][]; total?: ReactNode[] }) {
  return (
    <div className="admin-table dial-table">
      <table>
        <thead>
          <tr>
            {head.map((h, n) => (
              <th key={h || n} scope="col" className={n ? "num" : undefined}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, k) => (
            <tr key={k}>
              {r.map((v, n) =>
                n ? (
                  <td key={n} className="num">
                    {v}
                  </td>
                ) : (
                  <th key={n} scope="row">
                    {v}
                  </th>
                ),
              )}
            </tr>
          ))}
        </tbody>
        {total ? (
          <tfoot>
            <tr>
              {total.map((v, n) =>
                n ? (
                  <td key={n} className="num">
                    {v}
                  </td>
                ) : (
                  <th key={n} scope="row">
                    {v}
                  </th>
                ),
              )}
            </tr>
          </tfoot>
        ) : null}
      </table>
    </div>
  );
}

/** One bar for each month or week, with its number on top. */
function Bars({ label, bars }: { label: string; bars: { name: string; value: number; text: string }[] }) {
  const max = Math.max(...bars.map((b) => b.value), 1);
  return (
    <ol className="dial-bars" aria-label={label}>
      {bars.map((b) => (
        <li key={b.name}>
          <span className="dial-bar-text">{b.text}</span>
          <span className="dial-bar" style={{ height: `${Math.round((Math.max(b.value, 0) / max) * 120)}px` }} />
          <span className="muted dial-bar-name">{b.name}</span>
        </li>
      ))}
    </ol>
  );
}

const Person = ({ id, email }: { id: string | null; email: string | null }) => (id ? <a href={`/admin/users/${id}`}>{email}</a> : <>No owner</>);

function MonthlyCard({ i, lastMonth }: { i: AdminIncome; lastMonth: string }) {
  const m = i.monthly;
  const started = m.months.some((x) => x.cents !== 0n) || m.changes.started.n > 0;
  return (
    <>
      <Head title="Monthly income" big={usd(m.cents)} sub={`${m.customers} paying customer${m.customers === 1 ? "" : "s"}`}>
        <a href="/admin/workspaces?show=paid">See paying customers</a>
        <Goal goal="monthly_income" value={m.goalCents ? usd(m.goalCents) : ""} label="Monthly income goal, blank for none" />
      </Head>
      {started ? (
        <div className="dial-cols">
          <div>
            <h3>Where it comes from</h3>
            <Rows
              head={["Plan", "Customers", "Pay monthly", "Pay yearly", "A month"]}
              rows={m.plans.filter((p) => p.plan !== "extra" || p.customers).map((p) => [PLAN[p.plan], p.customers, p.payMonthly, p.payYearly, usd(p.cents)])}
              total={["Total", m.customers, "", "", usd(m.cents)]}
            />
            <p className="muted">
              Yearly plans count as one twelfth each month. Free trials are left out until they are charged.
              {m.plans.some((p) => p.plan === "extra" && p.customers) ? " Extra accounts belong to Personal customers already counted." : ""}
            </p>
          </div>
          <div>
            <h3>Last six months</h3>
            <Bars label="Monthly income by month" bars={m.months.map((x) => ({ name: monthName(x.month, "short"), value: Number(x.cents), text: formatUsd(((x.cents + 50n) / 100n) * 100n) }))} />
            <h3>What changed in {monthName(i.month, "long")}</h3>
            <Rows
              head={["Change", "Customers", "A month"]}
              rows={[
                ["Started paying", m.changes.started.n, signed(m.changes.started.cents)],
                ["Changed plan", m.changes.changed.n, signed(m.changes.changed.cents)],
                ["Stopped paying", m.changes.stopped.n, signed(m.changes.stopped.cents)],
              ]}
              total={[`Since ${lastMonth}`, signedN(m.changes.started.n - m.changes.stopped.n), signed(m.changeCents)]}
            />
          </div>
        </div>
      ) : (
        <p>No paying customers yet. The first one shows here when their 30-day trial ends and the card is charged.</p>
      )}
    </>
  );
}

function CollectedCard({ i }: { i: AdminIncome }) {
  const c = i.collected;
  const month = monthName(i.month, "long");
  const any = c.dueCents > 0n || c.refunds.n > 0 || c.feeCents !== 0n;
  return (
    <>
      <Head title={`Collected in ${month}`} big={usd(c.cents)} sub={c.dueCents > 0n ? `of ${usd(c.dueCents)} due this month` : ""}>
        <a href={stripeUrl("payments")} target="_blank" rel="noopener noreferrer">
          Open Stripe
        </a>
      </Head>
      {any ? (
        <div className="dial-cols">
          <div>
            <h3>Money in</h3>
            <Rows head={[`${month} so far`, "Payments", "Amount"]} rows={c.plans.map((p) => [PLAN[p.plan], p.payments, usd(p.cents)])} total={["Collected", c.payments, usd(c.cents)]} />
            <Rows
              head={["After Stripe", "", "Amount"]}
              rows={[
                ["Refunds and disputes", c.refunds.n, usd(c.refunds.cents)],
                ["Stripe fees", "", usd(c.feeCents)],
              ]}
              total={["Yours to keep", "", usd(c.keptCents)]}
            />
          </div>
          <div>
            <h3>Still due in {month}</h3>
            <Rows
              head={["Due", "Payments", "Amount"]}
              rows={[
                ["Renewals and first payments", c.toCome.n, usd(c.toCome.cents)],
                ["Failed payments", c.failed.length, usd(c.failedCents)],
              ]}
              total={["Still due", c.toCome.n + c.failed.length, usd(c.toCome.cents + c.failedCents)]}
            />
            <p className="muted">A yearly plan shows its full price in the month it is paid, so this dial can jump while Monthly income stays steady.</p>
            {c.failed.length ? (
              <>
                <h3>Failed payment{c.failed.length === 1 ? "" : "s"}</h3>
                <ul className="dial-failed">
                  {c.failed.slice(0, 10).map((f, n) => (
                    <li key={n}>
                      <span>
                        <strong>
                          <Person id={f.userId} email={f.email} />
                        </strong>
                        <br />
                        {PLAN[f.plan]}, {usd(f.cents)}
                      </span>
                      {f.customer ? (
                        <a href={stripeCustomerUrl(f.customer)} target="_blank" rel="noopener noreferrer">
                          Open in Stripe
                        </a>
                      ) : null}
                    </li>
                  ))}
                </ul>
                {c.failed.length > 10 ? <a href="/admin/workspaces?show=past_due">See all {c.failed.length}</a> : null}
              </>
            ) : null}
          </div>
        </div>
      ) : (
        <p>No payments yet. Charges, refunds and Stripe fees show here as they happen.</p>
      )}
    </>
  );
}

function TrialsCard({ i }: { i: AdminIncome }) {
  const t = i.trials;
  return (
    <>
      <Head title="Trials that stayed" big={t.ended ? `${t.stayed} of ${t.ended}` : "0"} sub={t.ended ? "that ended in the last 30 days became paying" : "ended in the last 30 days"}>
        <a href="/admin/workspaces?show=trial">See everyone on trial</a>
      </Head>
      {t.onTrial || t.ended ? (
        <div className="dial-cols">
          <div>
            <h3>On trial now</h3>
            <Rows head={["Plan", "People", "Canceling", "Worth a month"]} rows={t.plans.map((p) => [PLAN[p.plan], p.people, p.canceling, usd(p.cents)])} total={["Total", t.onTrial, t.canceling, usd(t.worthCents)]} />
            <p className="muted">Worth a month is what Monthly income would gain if every trial stayed.</p>
          </div>
          <div>
            <h3>Ending in the next 7 days</h3>
            {t.ending.length ? (
              <Rows head={["Person", "Plan", "Ends"]} rows={t.ending.map((e) => [<Person key="p" id={e.userId} email={e.email} />, PLAN[e.plan], `${day(e.ends)}${e.canceling ? ", canceling" : ""}`])} />
            ) : (
              <p className="muted">No one.</p>
            )}
          </div>
        </div>
      ) : (
        <p>No trials yet. People on trial show here with the day each one ends.</p>
      )}
    </>
  );
}

function SignupsCard({ i }: { i: AdminIncome }) {
  const s = i.signups;
  const steps: [string, number][] = [
    ["Signed up", s.total],
    ["Confirmed their email", s.confirmed],
    ["Made a budget", s.madeBudget],
    ["Started a free trial", s.startedTrial],
  ];
  const week = (from: string) => `${Number(from.slice(5, 7))}/${Number(from.slice(8, 10))}`;
  const kinds = { personal: "Personal", business: "Business", none: "No budget of their own" };
  return (
    <>
      <Head title="Signups" big={s.total.toLocaleString("en-US")} sub="in the last 4 weeks">
        <a href="/admin/users">See everyone</a>
        <Goal goal="signups" value={s.goal ? String(s.goal) : ""} label="Signups goal for 4 weeks, blank for none" />
      </Head>
      {s.weeks.some((w) => w.n) ? (
        <div className="dial-cols">
          <div>
            <h3>How far they got</h3>
            <ul className="dial-steps">
              {steps.map(([name, n], k) => (
                <li key={name}>
                  <span>{name}</span>
                  <span>
                    {n}
                    {k && s.total ? ` (${percent(n, s.total)}%)` : ""}
                  </span>
                  <span className="dial-step-track">
                    <span style={{ width: `${s.total ? (n / s.total) * 100 : 0}%` }} />
                  </span>
                </li>
              ))}
            </ul>
            <Rows head={["Kind", "Signups", "On trial"]} rows={s.kinds.map((k) => [kinds[k.kind], k.n, k.onTrial])} total={["Total", s.total, s.kinds.reduce((x, k) => x + k.onTrial, 0)]} />
          </div>
          <div>
            <h3>Signups each week</h3>
            <Bars label="Signups by week, named by the first day" bars={s.weeks.map((w) => ({ name: week(w.from), value: w.n, text: String(w.n) }))} />
            {s.newest.length ? (
              <>
                <h3>Newest</h3>
                <Rows head={["Person", "Signed up"]} rows={s.newest.map((n) => [<Person key="p" id={n.userId} email={n.email} />, day(n.at)])} />
              </>
            ) : null}
          </div>
        </div>
      ) : (
        <p>No signups in the last 8 weeks. New people show here with how far they got.</p>
      )}
    </>
  );
}
