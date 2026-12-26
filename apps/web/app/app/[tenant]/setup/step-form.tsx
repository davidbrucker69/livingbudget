"use client";

import { useState, useTransition, type ReactNode } from "react";
import { saveStep } from "./actions";
import type { FormAnswers, FormChange, FormDebt, SetupBill, SetupGoal, SetupIncome } from "./form-answers";

// One wizard step at a time. What is typed lives here until Continue, and a refusal keeps it.

export interface Choices {
  starterBills: readonly string[];
  starterSpending: readonly { name: string; flexible: boolean }[];
  reminders: boolean;
  checkups: boolean;
  fullForecast: boolean;
  sharing: boolean;
}

const FREQ: [string, string][] = [
  ["weekly", "Every week"],
  ["biweekly", "Every 2 weeks"],
  ["semimonthly", "Twice a month"],
  ["monthly", "Every month"],
  ["quarterly", "Every 3 months"],
  ["yearly", "Every year"],
];
const DEBT_KIND: [string, string][] = [
  ["credit_card", "Credit or store card"],
  ["car", "Car loan"],
  ["student", "Student loan"],
  ["medical", "Medical bill"],
  ["personal_loan", "Personal loan"],
  ["tax", "Taxes owed"],
  ["mortgage", "Mortgage"],
  ["other", "Something else"],
];
const SITUATION: [FormAnswers["situations"][number], string, string][] = [
  ["scratch", "I am starting from scratch", "No budget yet, or none that stuck."],
  ["short", "I run short before payday", "The money is gone before the month is."],
  ["debt", "I want to pay off debt", "Cards, loans or anything else with a balance."],
  ["behind", "I am behind on something", "A bill, a card or taxes are past due."],
  ["savings", "I want to build savings", "An emergency fund, a trip, a down payment."],
  ["varies", "My income changes", "Tips, commissions, gigs or seasonal work."],
  ["partner", "I share money with someone", "Two people, one plan."],
  ["change", "Something big is coming", "A baby, a move, a new job, retirement."],
  ["business", "I also run a business", "Keep it separate from the household."],
];

function Text({ label, value, set, width, ...rest }: { label: string; value: string; set: (v: string) => void; width?: number } & Omit<React.InputHTMLAttributes<HTMLInputElement>, "onChange" | "value" | "width">) {
  return (
    <label>
      {label}
      <input value={value} onChange={(e) => set(e.target.value)} style={width ? { width } : undefined} {...rest} />
    </label>
  );
}
const Money = (p: { label: string; value: string; set: (v: string) => void; placeholder?: string }) => <Text {...p} width={130} inputMode="decimal" placeholder={p.placeholder ?? "0.00"} />;
function Pick({ label, value, set, options }: { label: string; value: string; set: (v: string) => void; options: readonly [string, string][] }) {
  return (
    <label>
      {label}
      <select value={value} onChange={(e) => set(e.target.value)}>
        {options.map(([k, t]) => (
          <option key={k} value={k}>
            {t}
          </option>
        ))}
      </select>
    </label>
  );
}
function Check({ checked, set, children }: { checked: boolean; set: (v: boolean) => void; children: ReactNode }) {
  return (
    <label className="check">
      <input type="checkbox" checked={checked} onChange={(e) => set(e.target.checked)} />
      {children}
    </label>
  );
}

/** A list of rows a person can add to, fill in and take away. */
function Rows<T>({ rows, set, blank, add, name, children }: { rows: T[]; set: (rows: T[]) => void; blank: () => T; add: string; name: (row: T, i: number) => string; children: (row: T, patch: (p: Partial<T>) => void) => ReactNode }) {
  return (
    <>
      {rows.map((row, i) => (
        <fieldset className="card setup-row" key={i}>
          <legend>{name(row, i)}</legend>
          {children(row, (p) => set(rows.map((x, j) => (j === i ? { ...x, ...p } : x))))}
          <button type="button" className="plain" onClick={() => set(rows.filter((_, j) => j !== i))} aria-label={`Remove ${name(row, i)}`}>
            Remove
          </button>
        </fieldset>
      ))}
      <p>
        <button type="button" className="plain" onClick={() => set([...rows, blank()])}>
          {add}
        </button>
      </p>
    </>
  );
}

function Quick({ names, taken, pick }: { names: readonly string[]; taken: string[]; pick: (n: string) => void }) {
  const left = names.filter((n) => !taken.some((t) => t.trim().toLowerCase() === n.toLowerCase()));
  return left.length ? (
    <div className="row setup-quick" role="group" aria-label="Quick add">
      {left.map((n) => (
        <button type="button" className="plain" key={n} onClick={() => pick(n)}>
          + {n}
        </button>
      ))}
    </div>
  ) : null;
}

export function StepForm({ tenant, step, answers, choices, back }: { tenant: string; step: string; answers: FormAnswers; choices: Choices; back: string | null }) {
  const [a, setA] = useState(answers);
  const [zeroOk, setZeroOk] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const put = (p: Partial<FormAnswers>) => {
    setError("");
    setA((x) => ({ ...x, ...p }));
  };
  const partner = a.situations.includes("partner");

  const newBill = (name = ""): SetupBill => ({ ref: null, name, amount: "", frequency: "monthly", nextOn: "", locked: true, paidBy: "" });
  const newDebt = (): FormDebt => ({ ref: null, name: "", kind: "credit_card", balance: "", rate: "", minimum: "", dueOn: "", pastDue: false });
  const newIncome = (): SetupIncome => ({ ref: null, name: a.incomes.length ? "" : "Paycheck", amount: "", frequency: "biweekly", nextOn: "", varies: a.situations.includes("varies"), usual: "", best: "" });
  const newChange = (): FormChange => ({ ref: null, name: "", amount: "", direction: "out", startsOn: "", endsOn: "", once: true });
  const goalKey = () => `g${Date.now()}${a.goals.length}`;
  const zero = /^\$?0*(\.0*)?$/.test(a.personal.trim()) && a.personal.trim() !== "";

  const body = (): ReactNode => {
    switch (step) {
      case "situation":
        return (
          <>
            <p className="muted">Pick everything that fits. It only changes what we ask.</p>
            <div className="setup-choices">
              {SITUATION.map(([k, t, more]) => (
                <label className="card setup-choice" key={k}>
                  <input type="checkbox" checked={a.situations.includes(k)} onChange={(e) => put({ situations: e.target.checked ? [...a.situations, k] : a.situations.filter((s) => s !== k) })} />
                  <span>
                    <strong>{t}</strong>
                    <span className="muted">{more}</span>
                  </span>
                </label>
              ))}
            </div>
            {partner ? (
              <p className="note">
                One of you can set up the whole plan. {choices.sharing ? "When it is done, invite the other from People." : "Giving each of you a sign in is part of the Personal plan."}
              </p>
            ) : null}
            {a.situations.includes("business") ? (
              <p className="note">
                This setup is for your household. Your business gets its own budget: start one from <a href="/app">My budgets</a>, and count only what you pay yourself as income here.
              </p>
            ) : null}
          </>
        );
      case "goals":
        return (
          <>
            <p className="muted">One to three is plenty. A reason you care about is what keeps you going, and only you can see yours, even in a shared budget.</p>
            {a.goals.map((g, i) => {
              const set = (p: Partial<SetupGoal>) => put({ goals: a.goals.map((x, j) => (j === i ? { ...x, ...p } : x)) });
              const title = g.kind === "debt" ? "Pay off debt" : g.kind === "steady" ? "Get through the month" : g.name || "Save for something";
              return (
                <fieldset className="card setup-row" key={g.key}>
                  <legend>{title}</legend>
                  {g.kind === "savings" ? (
                    <div className="row">
                      <Text label="What are you saving for?" value={g.name} set={(name) => set({ name })} maxLength={60} placeholder="Emergency money" />
                      <Money label="How much?" value={g.target} set={(target) => set({ target })} placeholder="1,000.00" />
                      <Text label="By when?" type="date" value={g.date} set={(date) => set({ date })} />
                      <Money label="Saved so far" value={g.saved} set={(saved) => set({ saved })} />
                    </div>
                  ) : (
                    <p className="muted">{g.kind === "debt" ? "You will list what you owe in a later step." : "Making it to the end of the month with something left is a real goal."}</p>
                  )}
                  <label>
                    Why does this matter to you? (optional)
                    <textarea value={g.why} onChange={(e) => set({ why: e.target.value })} maxLength={300} rows={2} placeholder="So a flat tire is not a crisis." />
                  </label>
                  <button type="button" className="plain" onClick={() => put({ goals: a.goals.filter((_, j) => j !== i) })} aria-label={`Remove ${title}`}>
                    Remove
                  </button>
                </fieldset>
              );
            })}
            {a.goals.length < 3 ? (
              <div className="row setup-quick" role="group" aria-label="Add a goal">
                {(
                  [
                    ["savings", "+ Save for something"],
                    ["debt", "+ Pay off debt"],
                    ["steady", "+ Get through the month"],
                  ] as const
                )
                  .filter(([k]) => k === "savings" || !a.goals.some((g) => g.kind === k))
                  .map(([kind, t]) => (
                    <button type="button" className="plain" key={kind} onClick={() => put({ goals: [...a.goals, { key: goalKey(), ref: null, kind, name: "", why: "", target: "", date: "", saved: "" }] })}>
                      {t}
                    </button>
                  ))}
              </div>
            ) : null}
          </>
        );
      case "income":
        return (
          <>
            <p className="muted">What lands in your account, after taxes. If it changes, we plan on your lowest month, so a good month is a bonus and a slow one is not a crisis.</p>
            <Rows rows={a.incomes} set={(incomes) => put({ incomes })} blank={newIncome} add="+ Add pay" name={(s, i) => s.name || `Pay ${i + 1}`}>
              {(s, set) => (
                <>
                  <div className="row">
                    <Text label="Name" value={s.name} set={(name) => set({ name })} maxLength={60} placeholder="Paycheck" />
                    {s.varies ? (
                      <>
                        <Money label="Lowest month" value={s.amount} set={(amount) => set({ amount })} />
                        <Money label="Usual month (optional)" value={s.usual} set={(usual) => set({ usual })} />
                        <Money label="Best month (optional)" value={s.best} set={(best) => set({ best })} />
                      </>
                    ) : (
                      <>
                        <Money label="Amount each time" value={s.amount} set={(amount) => set({ amount })} />
                        <Pick label="How often" value={s.frequency} set={(frequency) => set({ frequency })} options={FREQ} />
                        <Text label="Next payday" type="date" value={s.nextOn} set={(nextOn) => set({ nextOn })} />
                      </>
                    )}
                  </div>
                  <Check checked={s.varies} set={(varies) => set({ varies })}>
                    This changes from month to month
                  </Check>
                </>
              )}
            </Rows>
            <div className="card">
              <Money label="Cash you have today (optional)" value={a.cash} set={(cash) => put({ cash })} />
              <p className="muted">Checking plus anything else you pay bills from. The forecast starts here.</p>
            </div>
          </>
        );
      case "bills":
        return (
          <>
            <p className="muted">
              Start with what keeps your home, lights, phone and job going. Loans and card payments get their own step later.
            </p>
            <Quick names={choices.starterBills} taken={a.bills.map((b) => b.name)} pick={(n) => put({ bills: [...a.bills, newBill(n)] })} />
            <Rows rows={a.bills} set={(bills) => put({ bills })} blank={newBill} add="+ Add another bill" name={(b, i) => b.name || `Bill ${i + 1}`}>
              {(b, set) => (
                <>
                  <div className="row">
                    <Text label="Name" value={b.name} set={(name) => set({ name })} maxLength={60} />
                    <Money label="Amount" value={b.amount} set={(amount) => set({ amount })} />
                    <Pick label="How often" value={b.frequency} set={(frequency) => set({ frequency })} options={FREQ} />
                    <Text label="Next due date" type="date" value={b.nextOn} set={(nextOn) => set({ nextOn })} />
                    {partner ? <Text label="Who pays it? (optional)" value={b.paidBy} set={(paidBy) => set({ paidBy })} maxLength={60} /> : null}
                  </div>
                  <Check checked={b.locked} set={(locked) => set({ locked })}>
                    Must pay. A checkup never suggests going below it.
                  </Check>
                  <Check checked={!!b.late} set={(late) => set({ late })}>
                    I still owe the last one (past due)
                  </Check>
                </>
              )}
            </Rows>
          </>
        );
      case "spending":
        return (
          <>
            <p className="muted">Your best guess for a month is fine. After two months of real spending, a checkup will show you where the guess was off.</p>
            <Quick names={choices.starterSpending.map((s) => s.name)} taken={a.spending.map((s) => s.name)} pick={(n) => put({ spending: [...a.spending, { name: n, amount: "", flexible: choices.starterSpending.find((s) => s.name === n)?.flexible ?? false }] })} />
            <Rows rows={a.spending} set={(spending) => put({ spending })} blank={() => ({ name: "", amount: "", flexible: false })} add="+ Add something else" name={(s, i) => s.name || `Spending ${i + 1}`}>
              {(s, set) => (
                <>
                  <div className="row">
                    <Text label="Name" value={s.name} set={(name) => set({ name })} maxLength={60} />
                    <Money label="A month" value={s.amount} set={(amount) => set({ amount })} />
                  </div>
                  <Check checked={s.flexible} set={(flexible) => set({ flexible })}>
                    This could shrink in a tight month
                  </Check>
                </>
              )}
            </Rows>
          </>
        );
      case "personal":
        return (
          <>
            <p>
              A budget with nothing in it for you does not last. This is money to spend on anything, with no explaining. We never suggest cutting it.
            </p>
            <div className="card">
              <Money label="Money for you each month" value={a.personal} set={(personal) => put({ personal })} placeholder="60.00" />
              {zero ? (
                <Check checked={zeroOk} set={setZeroOk}>
                  Yes, start at $0.00 for now. I can add to it later.
                </Check>
              ) : null}
            </div>
          </>
        );
      case "debts":
        return (
          <>
            <p className="muted">Have your latest statements handy. Nothing here contacts a lender or moves money. No debts? Continue.</p>
            <Rows rows={a.debts} set={(debts) => put({ debts })} blank={newDebt} add={a.debts.length ? "+ Add another debt" : "+ Add a debt"} name={(d, i) => d.name || `Debt ${i + 1}`}>
              {(d, set) => (
                <>
                  <div className="row">
                    <Text label="Name" value={d.name} set={(name) => set({ name })} maxLength={60} placeholder="Visa" />
                    <Pick label="Kind" value={d.kind} set={(kind) => set({ kind })} options={DEBT_KIND} />
                    <Money label="You owe" value={d.balance} set={(balance) => set({ balance })} />
                    <Text label="Yearly rate (%)" value={d.rate} set={(rate) => set({ rate })} inputMode="decimal" placeholder="24.99" width={110} />
                    <Money label="Required monthly payment" value={d.minimum} set={(minimum) => set({ minimum })} />
                    <Text label="Next due date" type="date" value={d.dueOn} set={(dueOn) => set({ dueOn })} />
                  </div>
                  <Check checked={d.pastDue} set={(pastDue) => set({ pastDue })}>
                    This one is past due
                  </Check>
                </>
              )}
            </Rows>
            {a.debts.length ? (
              <fieldset className="card setup-row">
                <legend>How do you want to pay it down?</legend>
                <label className="check">
                  <input type="radio" name="order" checked={a.order === "smallest"} onChange={() => put({ order: "smallest" })} />
                  Smallest balance first. You see one gone sooner.
                </label>
                <label className="check">
                  <input type="radio" name="order" checked={a.order === "highest_rate"} onChange={() => put({ order: "highest_rate" })} />
                  Highest rate first. It usually costs less interest.
                </label>
                <Money label="Extra you could put toward debt each month (optional)" value={a.extra} set={(extra) => put({ extra })} />
                <p className="muted">When one is paid off, its payment moves to the next one.</p>
              </fieldset>
            ) : null}
          </>
        );
      case "changes":
        return (
          <>
            <p className="muted">Add what you know is coming, with your best guess at the amount. {choices.fullForecast ? "It shows in your forecast on its date." : "The reality check tells you if it would put you over, and your forecast shows it once it is this month or next. The Personal plan shows 12 months ahead."}</p>
            <Rows rows={a.changes} set={(changes) => put({ changes })} blank={newChange} add="+ Add a change" name={(x, i) => x.name || `Change ${i + 1}`}>
              {(x, set) => (
                <div className="row">
                  <Text label="What is changing?" value={x.name} set={(name) => set({ name })} maxLength={60} placeholder="Daycare starts" />
                  <Pick
                    label="Money"
                    value={x.direction}
                    set={(d) => set({ direction: d as FormChange["direction"] })}
                    options={[
                      ["out", "Going out"],
                      ["in", "Coming in"],
                    ]}
                  />
                  <Money label="Amount" value={x.amount} set={(amount) => set({ amount })} />
                  <Pick
                    label="How often"
                    value={x.once ? "once" : "monthly"}
                    set={(v) => set({ once: v === "once" })}
                    options={[
                      ["once", "One time"],
                      ["monthly", "Every month"],
                    ]}
                  />
                  <Text label={x.once ? "On" : "Starting"} type="date" value={x.startsOn} set={(startsOn) => set({ startsOn })} />
                  {x.once ? null : <Text label="Last date (optional)" type="date" value={x.endsOn} set={(endsOn) => set({ endsOn })} />}
                </div>
              )}
            </Rows>
          </>
        );
      case "settings":
        return (
          <div className="card">
            {choices.checkups ? (
              <>
                <Check checked={a.checkups} set={(checkups) => put({ checkups })}>
                  Run a checkup for me every month
                </Check>
                {a.checkups ? <Text label="On this day of the month (1 to 28)" type="number" min={1} max={28} width={90} value={String(a.runDay)} set={(v) => put({ runDay: Number(v) })} /> : null}
              </>
            ) : (
              <p className="muted">
                You can run a checkup any time. Automatic monthly checkups are part of the Personal plan. <a href={`/app/${tenant}/billing`}>See plans</a>
              </p>
            )}
            <p className="muted">A checkup compares the plan with what you really spent and suggests changes. Nothing changes until you accept it.</p>
            {choices.reminders ? (
              <Check checked={a.reminders} set={(reminders) => put({ reminders })}>
                Email me 3 days before a bill is due
              </Check>
            ) : (
              <p className="muted">Bill reminder emails are part of the Personal plan.</p>
            )}
          </div>
        );
      default:
        return null;
    }
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        setError("");
        start(async () => {
          const r = await saveStep(tenant, step, { ...a, zeroOk });
          if (r?.error) setError(r.error);
        });
      }}
    >
      {body()}
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="row setup-nav">
        <button type="submit" disabled={pending}>
          {pending ? "Saving" : "Save and continue"}
        </button>
        {back ? <a href={back}>Back</a> : null}
      </div>
    </form>
  );
}
