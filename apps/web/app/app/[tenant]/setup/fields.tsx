"use client";

import { useEffect, useRef, useTransition, type ReactNode } from "react";
import { fieldForError } from "@/lib/field-for-error";
import type { FormChange, FormDebt, SetupGoal } from "./form-answers";

// The parts both setup forms share, for a household and for a business.

export const FREQ: [string, string][] = [
  ["weekly", "Every week"],
  ["biweekly", "Every 2 weeks"],
  ["semimonthly", "Twice a month"],
  ["monthly", "Every month"],
  ["quarterly", "Every 3 months"],
  ["yearly", "Every year"],
];

export function Text({ label, value, set, width, ...rest }: { label: string; value: string; set: (v: string) => void; width?: number } & Omit<React.InputHTMLAttributes<HTMLInputElement>, "onChange" | "value" | "width">) {
  return (
    <label>
      {label}
      <input value={value} onChange={(e) => set(e.target.value)} style={width ? { width } : undefined} {...rest} />
    </label>
  );
}
export const Money = (p: { label: string; value: string; set: (v: string) => void; placeholder?: string }) => <Text {...p} width={130} inputMode="decimal" placeholder={p.placeholder ?? "0.00"} />;
export function Pick({ label, value, set, options }: { label: string; value: string; set: (v: string) => void; options: readonly [string, string][] }) {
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
export function Check({ checked, set, children }: { checked: boolean; set: (v: boolean) => void; children: ReactNode }) {
  return (
    <label className="check">
      <input type="checkbox" checked={checked} onChange={(e) => set(e.target.checked)} />
      {children}
    </label>
  );
}

/** A list of rows a person can add to, fill in and take away. */
export function Rows<T>({ rows, set, blank, add, name, children }: { rows: T[]; set: (rows: T[]) => void; blank: () => T; add: string; name: (row: T, i: number) => string; children: (row: T, patch: (p: Partial<T>) => void) => ReactNode }) {
  const addButton = useRef<HTMLButtonElement>(null);
  return (
    <>
      {rows.map((row, i) => (
        <fieldset className="card setup-row" key={i}>
          <legend>{name(row, i)}</legend>
          {children(row, (p) => set(rows.map((x, j) => (j === i ? { ...x, ...p } : x))))}
          <button
            type="button"
            className="plain"
            onClick={() => {
              set(rows.filter((_, j) => j !== i));
              // This button goes with its row, so the keyboard moves on instead of losing its place.
              addButton.current?.focus();
            }}
            aria-label={`Remove ${name(row, i)}`}
          >
            Remove
          </button>
        </fieldset>
      ))}
      <p>
        <button ref={addButton} type="button" className="plain" onClick={() => set([...rows, blank()])}>
          {add}
        </button>
      </p>
    </>
  );
}

export function Quick({ names, taken, pick }: { names: readonly string[]; taken: string[]; pick: (n: string) => void }) {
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

export interface GoalWords {
  intro: string;
  steady: string;
  steadyNote: string;
  name: string;
  amount: string;
  why: string;
}
export const HOUSEHOLD_GOALS: GoalWords = {
  intro: "One to three is plenty. A reason you care about is what keeps you going, and only you can see yours, even in a shared budget.",
  steady: "Get through the month",
  steadyNote: "Making it to the end of the month with something left is a real goal.",
  name: "Emergency money",
  amount: "1,000.00",
  why: "So a flat tire is not a crisis.",
};

export function GoalsFields({ goals, set, words = HOUSEHOLD_GOALS }: { goals: SetupGoal[]; set: (goals: SetupGoal[]) => void; words?: GoalWords }) {
    return (
      <>
        <p className="muted">{words.intro}</p>
        {goals.map((g, i) => {
          const edit = (p: Partial<SetupGoal>) => set(goals.map((x, j) => (j === i ? { ...x, ...p } : x)));
          const title = g.kind === "debt" ? "Pay off debt" : g.kind === "steady" ? words.steady : g.name || "Save for something";
          return (
            <fieldset className="card setup-row" key={g.key}>
              <legend>{title}</legend>
              {g.kind === "savings" ? (
                <div className="row">
                  <Text label="What are you saving for?" value={g.name} set={(name) => edit({ name })} maxLength={60} placeholder={words.name} />
                  <Money label="How much?" value={g.target} set={(target) => edit({ target })} placeholder={words.amount} />
                  <Text label="By when?" type="date" value={g.date} set={(date) => edit({ date })} />
                  <Money label="Saved so far" value={g.saved} set={(saved) => edit({ saved })} />
                </div>
              ) : (
                <p className="muted">{g.kind === "debt" ? "You will list what you owe in a later step." : words.steadyNote}</p>
              )}
              <label>
                Why does this matter to you? (optional)
                <textarea value={g.why} onChange={(e) => edit({ why: e.target.value })} maxLength={300} rows={2} placeholder={words.why} />
              </label>
              <button
                type="button"
                className="plain"
                onClick={(e) => {
                  set(goals.filter((_, j) => j !== i));
                  // The add buttons may not be back yet, so the keyboard goes to the way on.
                  e.currentTarget.form?.querySelector<HTMLElement>("button[type=submit]")?.focus();
                }}
                aria-label={`Remove ${title}`}
              >
                Remove
              </button>
            </fieldset>
          );
        })}
        {goals.length < 3 ? (
          <div className="row setup-quick" role="group" aria-label="Add a goal">
            {(
              [
                ["savings", "+ Save for something"],
                ["debt", "+ Pay off debt"],
                ["steady", `+ ${words.steady}`],
              ] as const
            )
              .filter(([k]) => k === "savings" || !goals.some((g) => g.kind === k))
              .map(([kind, t]) => (
                <button type="button" className="plain" key={kind} onClick={() => set([...goals, { key: `g${Date.now()}${goals.length}`, ref: null, kind, name: "", why: "", target: "", date: "", saved: "" }])}>
                  {t}
                </button>
              ))}
          </div>
        ) : null}
      </>
    );
}

type DebtAnswers = { debts: FormDebt[]; order: "smallest" | "highest_rate"; extra: string };
export function DebtsFields({ a, put, kinds, intro, placeholder }: { a: DebtAnswers; put: (p: Partial<DebtAnswers>) => void; kinds: [string, string][]; intro: string; placeholder: string }) {
  const newDebt = (): FormDebt => ({ ref: null, name: "", kind: kinds[0]![0], balance: "", rate: "", minimum: "", dueOn: "", pastDue: false });
    return (
      <>
        <p className="muted">{intro}</p>
        <Rows rows={a.debts} set={(debts) => put({ debts })} blank={newDebt} add={a.debts.length ? "+ Add another debt" : "+ Add a debt"} name={(d, i) => d.name || `Debt ${i + 1}`}>
          {(d, set) => (
            <>
              <div className="row">
                <Text label="Name" value={d.name} set={(name) => set({ name })} maxLength={60} placeholder={placeholder} />
                <Pick label="Kind" value={d.kind} set={(kind) => set({ kind })} options={kinds} />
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
}

export function ChangesFields({ changes, set, intro, placeholder }: { changes: FormChange[]; set: (changes: FormChange[]) => void; intro: string; placeholder: string }) {
  const newChange = (): FormChange => ({ ref: null, name: "", amount: "", direction: "out", startsOn: "", endsOn: "", once: true });
    return (
      <>
        <p className="muted">{intro}</p>
        <Rows rows={changes} set={set} blank={newChange} add="+ Add a change" name={(x, i) => x.name || `Change ${i + 1}`}>
          {(x, edit) => (
            <div className="row">
              <Text label="What is changing?" value={x.name} set={(name) => edit({ name })} maxLength={60} placeholder={placeholder} />
              <Pick
                label="Money"
                value={x.direction}
                set={(d) => edit({ direction: d as FormChange["direction"] })}
                options={[
                  ["out", "Going out"],
                  ["in", "Coming in"],
                ]}
              />
              <Money label="Amount" value={x.amount} set={(amount) => edit({ amount })} />
              <Pick
                label="How often"
                value={x.once ? "once" : "monthly"}
                set={(v) => edit({ once: v === "once" })}
                options={[
                  ["once", "One time"],
                  ["monthly", "Every month"],
                ]}
              />
              <Text label={x.once ? "On" : "Starting"} type="date" value={x.startsOn} set={(startsOn) => edit({ startsOn })} />
              {x.once ? null : <Text label="Last date (optional)" type="date" value={x.endsOn} set={(endsOn) => edit({ endsOn })} />}
            </div>
          )}
        </Rows>
      </>
    );
}

/** One step: what it saves, what went wrong, and the way on. */
export function StepFrame({ save, error, setError, back, children }: { save: () => Promise<{ error: string }>; error: string; setError: (e: string) => void; back: string | null; children: ReactNode }) {
  const [pending, start] = useTransition();
  const form = useRef<HTMLFormElement>(null);
  // Go to the box that needs fixing and tie the message to it, or to the message itself when it
  // is about the whole step.
  useEffect(() => {
    if (!error || !form.current) return;
    const field = fieldForError(form.current, error);
    if (!field) {
      form.current.querySelector<HTMLElement>("#step-error")?.focus();
      return;
    }
    field.setAttribute("aria-invalid", "true");
    field.setAttribute("aria-describedby", "step-error");
    field.focus();
    return () => {
      field.removeAttribute("aria-invalid");
      field.removeAttribute("aria-describedby");
    };
  }, [error]);
  return (
    <form
      ref={form}
      onSubmit={(e) => {
        e.preventDefault();
        setError("");
        start(async () => {
          const r = await save();
          if (r?.error) setError(r.error);
        });
      }}
    >
      {children}
      {error ? (
        <p className="error" role="alert" id="step-error" tabIndex={-1}>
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
