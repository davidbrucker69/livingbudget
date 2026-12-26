"use client";

import { useState, type ReactNode } from "react";
import { BUSINESS_DEBTS } from "@/lib/debt-kinds";
import { saveBusinessStepAction } from "./business-actions";
import type { BusinessFormAnswers, FormCrew, SetupDivision, SetupOverhead } from "./business-form-answers";
import { ChangesFields, Check, DebtsFields, FREQ, GoalsFields, Money, Pick, Quick, Rows, StepFrame, Text, type GoalWords } from "./fields";

// One step of the business setup at a time, on the same parts as the household one.

export interface BusinessChoices {
  starterOverhead: readonly { name: string; kind: "expense" | "wage" | "equipment"; flexible: boolean }[];
  payDays: readonly number[];
  reminders: boolean;
  checkups: boolean;
  /** The company is already there, so its name is shown, not asked. */
  companyFixed: boolean;
}

const SITUATION: [BusinessFormAnswers["situations"][number], string, string][] = [
  ["start", "We are just starting", "No steady sales yet, or a plan on paper."],
  ["short", "We run short on cash", "It is tight before payroll or a big bill."],
  ["debt", "The business carries debt", "Loans, cards or a line of credit."],
  ["behind", "We are behind on taxes or vendors", "Something is past due."],
  ["seasonal", "Our sales are seasonal", "Busy months carry the slow ones."],
  ["growing", "We are growing or hiring", "New people, equipment or a bigger space."],
  ["pricing", "Our prices may be too low", "Plenty of work, and not much left over."],
];
const GOALS: GoalWords = {
  intro: "One to three is plenty. The reason is what keeps you going, and only you can see yours, even when others share this account.",
  steady: "Make every payroll without worry",
  steadyNote: "Knowing payroll is covered is a real goal. The cash forecast is where you will see it.",
  name: "Slow season cushion",
  amount: "10,000.00",
  why: "So I sleep the night before payday.",
};
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const PAYROLL = FREQ.filter(([k]) => k !== "quarterly" && k !== "yearly");
const COST_KIND: [string, string][] = [
  ["expense", "Bill or expense"],
  ["wage", "Office pay"],
  ["equipment", "Equipment or vehicles"],
];
const TAX_WHEN: [string, string][] = [
  ["federal", "Federal estimated tax dates (Jan, Apr, Jun, Sep 15)"],
  ["monthly", "Every month"],
  ["quarterly", "Every 3 months"],
  ["yearly", "Once a year"],
];

/** A typed amount as cents, only to show a running total. The server works out everything that is saved. */
const typed = (v: string): bigint => {
  const m = /^\$?([\d,]*)(?:\.(\d{0,2}))?$/.exec(v.trim());
  return m ? BigInt((m[1] ?? "").replace(/,/g, "") || "0") * 100n + BigInt((m[2] ?? "").padEnd(2, "0") || "0") : 0n;
};

export function BusinessStepForm({ tenant, step, answers, choices, back }: { tenant: string; step: string; answers: BusinessFormAnswers; choices: BusinessChoices; back: string | null }) {
  const [a, setA] = useState(answers);
  const [zeroOk, setZeroOk] = useState(false);
  const [error, setError] = useState("");
  const put = (p: Partial<BusinessFormAnswers>) => {
    setError("");
    setA((x) => ({ ...x, ...p }));
  };
  const has = (s: BusinessFormAnswers["situations"][number]) => a.situations.includes(s);
  const days = choices.payDays.map((d): [string, string] => [String(d), d === 0 ? "Right away" : `About ${d} days`]);
  const newDivision = (): SetupDivision => ({ ref: null, name: "", sales: "", materials: "", subs: "" });
  const newCrew = (): FormCrew => ({ ref: null, name: "", payType: "hourly", count: "1", hours: "", rate: "" });
  const newCost = (o?: { name: string; kind: SetupOverhead["kind"]; flexible: boolean }): SetupOverhead => ({ ref: null, name: "", kind: "expense", flexible: false, ...o, amount: "", frequency: "monthly", nextOn: "", accounts: [] });
  const zero = /^\$?0*(\.0*)?$/.test(a.owner.amount.trim()) && a.owner.amount.trim() !== "";

  const body = (): ReactNode => {
    switch (step) {
      case "situation":
        return (
          <>
            {choices.companyFixed ? (
              <p>
                This plan is for <strong>{a.company}</strong>.
              </p>
            ) : (
              <div className="card">
                <Text label="Company name" value={a.company} set={(company) => put({ company })} maxLength={120} width={320} />
              </div>
            )}
            <p className="muted">Pick everything that fits. It only changes what we ask.</p>
            <div className="setup-choices">
              {SITUATION.map(([k, t, more]) => (
                <label className="card setup-choice" key={k}>
                  <input
                    type="checkbox"
                    checked={has(k)}
                    onChange={(e) => put({ situations: e.target.checked ? [...a.situations, k] : a.situations.filter((s) => s !== k) })}
                  />
                  <span>
                    <strong>{t}</strong>
                    <span className="muted">{more}</span>
                  </span>
                </label>
              ))}
            </div>
          </>
        );
      case "goals":
        return <GoalsFields goals={a.goals} set={(goals) => put({ goals })} words={GOALS} />;
      case "sales": {
        const pattern = a.months.reduce((t, m) => t + typed(m), 0n);
        return (
          <>
            <p className="muted">What you plan to sell in a year, by kind of work, and what that work costs you to do. Guesses are fine. Leave out sales tax: it is not your money.</p>
            <Rows rows={a.divisions} set={(divisions) => put({ divisions })} blank={newDivision} add={a.divisions.length ? "+ Add another kind of work" : "+ Add a kind of work"} name={(d, i) => d.name || `Kind of work ${i + 1}`}>
              {(d, set) => (
                <div className="row">
                  <Text label="Kind of work, or what you sell" value={d.name} set={(name) => set({ name })} maxLength={60} placeholder="Installs" />
                  <Money label="Sales for the year" value={d.sales} set={(sales) => set({ sales })} />
                  <Money label="Materials for the year" value={d.materials} set={(materials) => set({ materials })} />
                  <Money label="Subcontractors for the year" value={d.subs} set={(subs) => set({ subs })} />
                </div>
              )}
            </Rows>
            <fieldset className="card setup-row">
              <legend>Other costs of doing the work (optional)</legend>
              <div className="row">
                <Money label="Equipment and fuel for jobs, a year" value={a.jobEquipment} set={(jobEquipment) => put({ jobEquipment })} />
                <Money label="Rentals for jobs, a year" value={a.rentals} set={(rentals) => put({ rentals })} />
              </div>
              <p className="muted">Pay for the people who do the work comes next. Rent, office costs and your own pay come after that.</p>
            </fieldset>
            <fieldset className="card setup-row">
              <legend>Do sales change through the year?</legend>
              <label className="check">
                <input type="radio" name="season" checked={a.season === "even"} onChange={() => put({ season: "even" })} />
                About the same every month
              </label>
              <label className="check">
                <input type="radio" name="season" checked={a.season === "months"} onChange={() => put({ season: "months" })} />
                Some months are much busier
              </label>
              {has("seasonal") && a.season === "even" ? <p className="muted">You said your sales are seasonal. Fill in the months and the forecast will show the slow ones coming.</p> : null}
              {a.season === "months" ? (
                <>
                  <p className="muted">Sales in a normal year, month by month. Only the pattern matters, so last year&apos;s rough numbers work even if this year will be bigger.</p>
                  <div className="setup-months">
                    {MONTHS.map((m, i) => (
                      <Money key={m} label={m} value={a.months[i] ?? ""} set={(v) => put({ months: MONTHS.map((_, j) => (j === i ? v : (a.months[j] ?? ""))) })} />
                    ))}
                  </div>
                  {pattern > 0n ? <p className="muted">These add up to {`$${String(pattern / 100n).replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${String(pattern % 100n).padStart(2, "0")}`}.</p> : null}
                </>
              ) : null}
            </fieldset>
          </>
        );
      }
      case "crew":
        return (
          <>
            <p className="muted">The people who do the work you sell. Office staff go in overhead, and you get your own step. No one yet? Continue.</p>
            <Rows rows={a.crew} set={(crew) => put({ crew })} blank={newCrew} add={a.crew.length ? "+ Add another job" : "+ Add a job"} name={(l, i) => l.name || `Job ${i + 1}`}>
              {(l, set) => (
                <div className="row">
                  <Text label="Job" value={l.name} set={(name) => set({ name })} maxLength={60} placeholder="Technician" />
                  <Text label="How many people" value={l.count} set={(count) => set({ count })} inputMode="numeric" width={110} />
                  <Pick
                    label="Paid"
                    value={l.payType}
                    set={(v) => set({ payType: v as FormCrew["payType"] })}
                    options={[
                      ["hourly", "By the hour"],
                      ["salary", "A salary"],
                    ]}
                  />
                  <Money label={l.payType === "hourly" ? "Pay an hour, each" : "Pay a year, each"} value={l.rate} set={(rate) => set({ rate })} />
                  {l.payType === "hourly" ? <Text label="Hours a year, each" value={l.hours} set={(hours) => set({ hours })} inputMode="numeric" width={110} placeholder="2,080" /> : null}
                </div>
              )}
            </Rows>
            {a.crew.some((l) => l.payType === "hourly") ? <p className="muted">40 hours a week all year is 2,080 hours. 30 weeks of 40 hours is 1,200.</p> : null}
            <fieldset className="card setup-row">
              <legend>Payroll</legend>
              <div className="row">
                <Text label="Payroll taxes and insurance on top of wages (%)" value={a.burden} set={(burden) => put({ burden })} inputMode="decimal" width={110} />
                <Pick label="How often you run payroll" value={a.payrollFrequency} set={(payrollFrequency) => put({ payrollFrequency })} options={PAYROLL} />
                <Text label="Next payday (optional)" type="date" value={a.payrollNext} set={(payrollNext) => put({ payrollNext })} />
              </div>
              <p className="muted">The percent covers your share of payroll taxes, workers comp, unemployment and benefits. Your payroll company or bookkeeper can tell you. Leave it blank if your pay amounts already include it.</p>
              {a.season === "months" ? (
                <Check checked={a.crewFollows} set={(crewFollows) => put({ crewFollows })}>
                  Crew hours go up and down with the busy months
                </Check>
              ) : null}
            </fieldset>
          </>
        );
      case "overhead":
        return (
          <>
            <p className="muted">What it costs to keep the doors open, busy or not. Leave out loan payments and your own pay: each has its own step.</p>
            <Quick names={choices.starterOverhead.map((o) => o.name)} taken={a.overhead.map((o) => o.name)} pick={(n) => put({ overhead: [...a.overhead, newCost(choices.starterOverhead.find((o) => o.name === n))] })} />
            <Rows rows={a.overhead} set={(overhead) => put({ overhead })} blank={() => newCost()} add="+ Add another cost" name={(o, i) => o.name || `Cost ${i + 1}`}>
              {(o, set) => (
                <>
                  <div className="row">
                    <Text label="Name" value={o.name} set={(name) => set({ name })} maxLength={60} />
                    <Pick label="Kind" value={o.kind} set={(kind) => set({ kind: kind as SetupOverhead["kind"] })} options={COST_KIND} />
                    <Money label="Amount each time" value={o.amount} set={(amount) => set({ amount })} />
                    <Pick label="How often" value={o.frequency} set={(frequency) => set({ frequency })} options={FREQ} />
                    <Text label="Next due (optional)" type="date" value={o.nextOn} set={(nextOn) => set({ nextOn })} />
                  </div>
                  <Check checked={o.flexible} set={(flexible) => set({ flexible })}>
                    This could shrink in a tight month
                  </Check>
                </>
              )}
            </Rows>
            <p className="muted">Without a due date, a cost is spread evenly over the year.{a.burden.trim() ? ` The ${a.burden.trim().replace(/%$/, "")}% for payroll taxes and insurance is added to office pay for you.` : ""}</p>
          </>
        );
      case "owner":
        return (
          <>
            <p>Your pay is a cost of the business, like rent. A plan that only works when you are paid nothing does not work. We never suggest cutting it.</p>
            <fieldset className="card setup-row">
              <legend>What the business pays you</legend>
              <div className="row">
                <Money label="Amount each time" value={a.owner.amount} set={(amount) => put({ owner: { ...a.owner, amount } })} />
                <Pick label="How often" value={a.owner.frequency} set={(frequency) => put({ owner: { ...a.owner, frequency } })} options={FREQ} />
                <Text label="Next payment (optional)" type="date" value={a.owner.nextOn} set={(nextOn) => put({ owner: { ...a.owner, nextOn } })} />
              </div>
              <Check checked={a.owner.onPayroll} set={(onPayroll) => put({ owner: { ...a.owner, onPayroll } })}>
                I am on payroll, with taxes taken out. Leave this off if you take draws.
              </Check>
              {zero ? (
                <Check checked={zeroOk} set={setZeroOk}>
                  Yes, start at $0.00 for now. I will come back to it.
                </Check>
              ) : null}
            </fieldset>
            <fieldset className="card setup-row">
              <legend>Profit you want to keep (optional)</legend>
              <Text label="Percent of sales, after every cost and your pay" value={a.targetMargin} set={(targetMargin) => put({ targetMargin })} inputMode="decimal" width={110} />
              <p className="muted">{has("pricing") ? "You said prices may be too low. Set this and the check will show what your prices would need to be to reach it." : "The check will show how close you are, and what prices would get you there."}</p>
            </fieldset>
          </>
        );
      case "cash":
        return (
          <>
            <p className="muted">A business can make a profit and still run out of cash, because money comes in later than it goes out. This is how the forecast sees it coming.</p>
            <fieldset className="card setup-row">
              <legend>Today</legend>
              <div className="row">
                <Money label="Cash in the bank (optional)" value={a.cash} set={(cash) => put({ cash })} />
                <Money label="Customers owe you" value={a.receivable} set={(receivable) => put({ receivable })} />
                <Money label="You owe vendors" value={a.payable} set={(payable) => put({ payable })} />
              </div>
              <p className="muted">
                Count only what you expect to be paid.{has("behind") ? " If you are paying a vendor or a tax bill down over time, leave it out here and list it with the debts next." : ""}
              </p>
            </fieldset>
            <fieldset className="card setup-row">
              <legend>How long it takes</legend>
              <div className="row">
                <Pick label="Customers pay you" value={String(a.customerDays)} set={(d) => put({ customerDays: Number(d) })} options={days} />
                <Pick label="You pay for materials and subcontractors" value={String(a.vendorDays)} set={(d) => put({ vendorDays: Number(d) })} options={days} />
              </div>
            </fieldset>
            <fieldset className="card setup-row">
              <legend>Income taxes (optional)</legend>
              <div className="row">
                <Money label="Each payment" value={a.tax.amount} set={(amount) => put({ tax: { ...a.tax, amount } })} />
                <Pick label="When" value={a.tax.frequency} set={(frequency) => put({ tax: { ...a.tax, frequency } })} options={TAX_WHEN} />
                {a.tax.frequency === "federal" ? null : <Text label="Next date (optional)" type="date" value={a.tax.nextOn} set={(nextOn) => put({ tax: { ...a.tax, nextOn } })} />}
              </div>
              <p className="muted">What the business sets aside for income tax, yours or its own. Your accountant can give you the amount. Payroll taxes are already in payroll.</p>
            </fieldset>
          </>
        );
      case "debts":
        return (
          <DebtsFields
            a={a}
            put={put}
            kinds={BUSINESS_DEBTS}
            placeholder="Truck loan"
            intro={`Have your latest statements handy. Nothing here contacts a lender or moves money.${has("behind") ? " Past due taxes or a vendor balance you are paying down belong here too, with what you plan to pay each month." : ""} No debts? Continue.`}
          />
        );
      case "changes":
        return (
          <ChangesFields
            changes={a.changes}
            set={(changes) => put({ changes })}
            placeholder={has("growing") ? "New hire starts" : "Opening costs"}
            intro="A hire, a truck, a bigger space, a big job paid up front. Add what you know is coming with your best guess at the amount, and it shows in your forecast on its date."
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
            ) : null}
            <p className="muted">A checkup compares the plan with your books and suggests changes. Nothing changes until you accept it. Load a new profit and loss each month so it has something to read.</p>
            {choices.reminders ? (
              <Check checked={a.reminders} set={(reminders) => put({ reminders })}>
                Email me 3 days before a debt payment is due
              </Check>
            ) : null}
          </div>
        );
      default:
        return null;
    }
  };

  return (
    <StepFrame save={() => saveBusinessStepAction(tenant, step, { ...a, zeroOk })} error={error} setError={setError} back={back}>
      {body()}
    </StepFrame>
  );
}
