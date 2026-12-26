"use client";

import { useState, type ReactNode } from "react";
import { saveStep } from "./actions";
import { HOUSEHOLD_DEBTS } from "@/lib/debt-kinds";
import { ChangesFields, Check, DebtsFields, FREQ, GoalsFields, Money, Pick, Quick, Rows, StepFrame, Text } from "./fields";
import type { FormAnswers, SetupBill, SetupIncome } from "./form-answers";

// One wizard step at a time. What is typed lives here until Continue, and a refusal keeps it.

export interface Choices {
  starterBills: readonly string[];
  starterSpending: readonly { name: string; flexible: boolean }[];
  reminders: boolean;
  checkups: boolean;
  fullForecast: boolean;
  sharing: boolean;
}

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

export function StepForm({ tenant, step, answers, choices, back }: { tenant: string; step: string; answers: FormAnswers; choices: Choices; back: string | null }) {
  const [a, setA] = useState(answers);
  const [zeroOk, setZeroOk] = useState(false);
  const [error, setError] = useState("");
  const put = (p: Partial<FormAnswers>) => {
    setError("");
    setA((x) => ({ ...x, ...p }));
  };
  const partner = a.situations.includes("partner");

  const newBill = (name = ""): SetupBill => ({ ref: null, name, amount: "", frequency: "monthly", nextOn: "", locked: true, paidBy: "" });
  const newIncome = (): SetupIncome => ({ ref: null, name: a.incomes.length ? "" : "Paycheck", amount: "", frequency: "biweekly", nextOn: "", varies: a.situations.includes("varies"), usual: "", best: "" });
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
        return <GoalsFields goals={a.goals} set={(goals) => put({ goals })} />;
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
        return <DebtsFields a={a} put={put} kinds={HOUSEHOLD_DEBTS} intro="Have your latest statements handy. Nothing here contacts a lender or moves money. No debts? Continue." placeholder="Visa" />;
      case "changes":
        return (
          <ChangesFields
            changes={a.changes}
            set={(changes) => put({ changes })}
            placeholder="Daycare starts"
            intro={`Add what you know is coming, with your best guess at the amount. ${choices.fullForecast ? "It shows in your forecast on its date." : "The reality check tells you if it would put you over, and your forecast shows it once it is this month or next. The Personal plan shows 12 months ahead."}`}
          />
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
    <StepFrame save={() => saveStep(tenant, step, { ...a, zeroOk })} error={error} setError={setError} back={back}>
      {body()}
    </StepFrame>
  );
}
