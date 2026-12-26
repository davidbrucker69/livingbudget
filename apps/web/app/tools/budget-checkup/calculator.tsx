"use client";

import { useId, useMemo, useState } from "react";
import {
  SAMPLES,
  computeCheckup,
  driftLabel,
  money,
  parseMoneyInput,
  validEmail,
  type CheckupInput,
  type ToolMode,
} from "@/lib/budget-checkup";
import { FREE_HREF } from "@/lib/offer";

interface LockedRow {
  id: number;
  name: string;
  amount: string;
}
interface FlexRow {
  id: number;
  name: string;
  planned: string;
  actual: string;
}

let nextId = 1;

function sampleRows(mode: ToolMode) {
  const s = SAMPLES[mode];
  return {
    income: s.income,
    locked: s.locked.map((l) => ({ id: nextId++, name: l.name, amount: l.amount })),
    flexible: s.flexible.map((l) => ({ id: nextId++, name: l.name, planned: l.planned, actual: l.actual })),
  };
}

function LockIcon() {
  return (
    <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true" focusable="false">
      <rect x="4" y="9" width="12" height="8" rx="2" fill="currentColor" />
      <path d="M7 9V6.5a3 3 0 0 1 6 0V9" fill="none" stroke="currentColor" strokeWidth="2" />
    </svg>
  );
}

export function BudgetCheckupCalculator() {
  const uid = useId();
  const [mode, setMode] = useState<ToolMode>("personal");
  const initial = useMemo(() => sampleRows("personal"), []);
  const [income, setIncome] = useState(initial.income);
  const [locked, setLocked] = useState<LockedRow[]>(initial.locked);
  const [flexible, setFlexible] = useState<FlexRow[]>(initial.flexible);

  const [email, setEmail] = useState("");
  const [firstName, setFirstName] = useState("");
  const [website, setWebsite] = useState("");
  const [sending, setSending] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [sent, setSent] = useState<{ emailed: boolean; message?: string } | null>(null);

  const sample = SAMPLES[mode];

  function loadSample(m: ToolMode) {
    const s = sampleRows(m);
    setIncome(s.income);
    setLocked(s.locked);
    setFlexible(s.flexible);
  }
  function switchMode(m: ToolMode) {
    if (m === mode) return;
    setMode(m);
    loadSample(m);
    setSent(null);
  }
  function clearAll() {
    setIncome("");
    setLocked(locked.map((l) => ({ ...l, amount: "" })));
    setFlexible(flexible.map((l) => ({ ...l, planned: "", actual: "" })));
  }

  // Parse every field. Empty fields after Clear count as 0 so the results stay readable.
  const errors: Record<string, string> = {};
  const read = (key: string, raw: string): number => {
    if (raw.trim() === "") return 0;
    const p = parseMoneyInput(raw);
    if (p.ok) return p.cents;
    errors[key] = p.error;
    return 0;
  };
  const incomeCents = read("income", income);
  const lockedCents = locked.map((l) => ({ name: l.name.trim() || "Locked bill", cents: read("L" + l.id, l.amount) }));
  const flexCents = flexible.map((l) => ({
    name: l.name.trim() || "Category",
    plannedCents: read("FP" + l.id, l.planned),
    actualCents: read("FA" + l.id, l.actual),
  }));
  const hasErrors = Object.keys(errors).length > 0;
  const input: CheckupInput = { mode, incomeCents, locked: lockedCents, flexible: flexCents };
  const r = computeCheckup(input);

  async function sendReport(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (!validEmail(email)) {
      setFormError("Enter a valid email address, like you@example.com.");
      return;
    }
    if (hasErrors) {
      setFormError("Fix the amounts marked above, then send your report.");
      return;
    }
    setSending(true);
    try {
      const res = await fetch("/api/tools/budget-checkup/report", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, firstName, website, mode, incomeCents, locked: lockedCents, flexible: flexCents }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; emailed?: boolean; error?: string; message?: string };
      if (!res.ok || !data.ok) {
        setFormError(data.error || "We could not send your report right now. Please try again in a few minutes.");
      } else {
        setSent({ emailed: data.emailed !== false, message: data.message });
      }
    } catch {
      setFormError("We could not reach the server. Check your connection and try again.");
    } finally {
      setSending(false);
    }
  }

  const err = (key: string) =>
    errors[key] ? (
      <span className="bc-error" id={uid + key + "-err"} role="alert">
        {errors[key]}
      </span>
    ) : null;
  const described = (key: string) => (errors[key] ? uid + key + "-err" : undefined);

  return (
    <div className="bc-tool">
      <div className="bc-toolbar">
        <div className="bc-toggle" role="group" aria-label="Budget type">
          <button type="button" className={"bc-toggle-btn" + (mode === "personal" ? " is-active" : "")} aria-pressed={mode === "personal"} onClick={() => switchMode("personal")}>
            Personal
          </button>
          <button type="button" className={"bc-toggle-btn" + (mode === "business" ? " is-active" : "")} aria-pressed={mode === "business"} onClick={() => switchMode("business")}>
            Business
          </button>
        </div>
        <div className="bc-toolbar-actions">
          <button type="button" className="bc-btn-soft" onClick={() => loadSample(mode)}>
            Reset sample
          </button>
          <button type="button" className="bc-btn-soft" onClick={clearAll}>
            Clear
          </button>
        </div>
      </div>
      <p className="bc-sample-note">Sample {mode === "business" ? "business" : "household"} numbers are loaded. Change any amount to use your own.</p>

      <div className="bc-grid">
        <div className="bc-inputs">
          <section className="bc-card" aria-labelledby={uid + "income-h"}>
            <h2 className="bc-h" id={uid + "income-h"}>
              {sample.incomeLabel}
            </h2>
            <label className="bc-label" htmlFor={uid + "income"}>
              Amount per month
            </label>
            <div className="bc-money">
              <span aria-hidden="true">$</span>
              <input
                id={uid + "income"}
                className={"bc-input" + (errors.income ? " is-invalid" : "")}
                inputMode="decimal"
                autoComplete="off"
                value={income}
                aria-invalid={!!errors.income}
                aria-describedby={described("income")}
                onChange={(e) => setIncome(e.target.value)}
              />
            </div>
            {err("income")}
          </section>

          <section className="bc-card" aria-labelledby={uid + "locked-h"}>
            <div className="bc-card-head">
              <h2 className="bc-h" id={uid + "locked-h"}>
                {sample.lockedTitle}
              </h2>
              <span className="bc-locked-badge">
                <LockIcon /> Locked
              </span>
            </div>
            <p className="bc-help">Locked bills stay at their exact amount in your next budget. Drift never moves them.</p>
            <ul className="bc-rows">
              {locked.map((l) => (
                <li className="bc-row is-locked" key={l.id}>
                  <div className="bc-field bc-name">
                    <label className="bc-label" htmlFor={uid + "Ln" + l.id}>
                      Bill
                    </label>
                    <input id={uid + "Ln" + l.id} className="bc-input" maxLength={60} value={l.name} onChange={(e) => setLocked(locked.map((x) => (x.id === l.id ? { ...x, name: e.target.value } : x)))} />
                  </div>
                  <div className="bc-field">
                    <label className="bc-label" htmlFor={uid + "La" + l.id}>
                      Amount
                    </label>
                    <div className="bc-money">
                      <span aria-hidden="true">$</span>
                      <input
                        id={uid + "La" + l.id}
                        className={"bc-input" + (errors["L" + l.id] ? " is-invalid" : "")}
                        inputMode="decimal"
                        autoComplete="off"
                        value={l.amount}
                        aria-invalid={!!errors["L" + l.id]}
                        aria-describedby={described("L" + l.id)}
                        onChange={(e) => setLocked(locked.map((x) => (x.id === l.id ? { ...x, amount: e.target.value } : x)))}
                      />
                    </div>
                    {err("L" + l.id)}
                  </div>
                  <button type="button" className="bc-remove" aria-label={"Remove " + (l.name || "locked bill")} onClick={() => setLocked(locked.filter((x) => x.id !== l.id))}>
                    Remove
                  </button>
                </li>
              ))}
            </ul>
            {locked.length < 30 ? (
              <button type="button" className="bc-btn-soft" onClick={() => setLocked([...locked, { id: nextId++, name: "", amount: "" }])}>
                Add line
              </button>
            ) : null}
          </section>

          <section className="bc-card" aria-labelledby={uid + "flex-h"}>
            <h2 className="bc-h" id={uid + "flex-h"}>
              {sample.flexibleTitle}
            </h2>
            <p className="bc-help">Enter what you planned and what you actually spent this month. A category drifts when actual is more than 5% away from planned.</p>
            <ul className="bc-rows">
              {flexible.map((l) => (
                <li className="bc-row is-flex" key={l.id}>
                  <div className="bc-field bc-name">
                    <label className="bc-label" htmlFor={uid + "Fn" + l.id}>
                      Category
                    </label>
                    <input id={uid + "Fn" + l.id} className="bc-input" maxLength={60} value={l.name} onChange={(e) => setFlexible(flexible.map((x) => (x.id === l.id ? { ...x, name: e.target.value } : x)))} />
                  </div>
                  <div className="bc-field">
                    <label className="bc-label" htmlFor={uid + "Fp" + l.id}>
                      Planned
                    </label>
                    <div className="bc-money">
                      <span aria-hidden="true">$</span>
                      <input
                        id={uid + "Fp" + l.id}
                        className={"bc-input" + (errors["FP" + l.id] ? " is-invalid" : "")}
                        inputMode="decimal"
                        autoComplete="off"
                        value={l.planned}
                        aria-invalid={!!errors["FP" + l.id]}
                        aria-describedby={described("FP" + l.id)}
                        onChange={(e) => setFlexible(flexible.map((x) => (x.id === l.id ? { ...x, planned: e.target.value } : x)))}
                      />
                    </div>
                    {err("FP" + l.id)}
                  </div>
                  <div className="bc-field">
                    <label className="bc-label" htmlFor={uid + "Fa" + l.id}>
                      Actual
                    </label>
                    <div className="bc-money">
                      <span aria-hidden="true">$</span>
                      <input
                        id={uid + "Fa" + l.id}
                        className={"bc-input" + (errors["FA" + l.id] ? " is-invalid" : "")}
                        inputMode="decimal"
                        autoComplete="off"
                        value={l.actual}
                        aria-invalid={!!errors["FA" + l.id]}
                        aria-describedby={described("FA" + l.id)}
                        onChange={(e) => setFlexible(flexible.map((x) => (x.id === l.id ? { ...x, actual: e.target.value } : x)))}
                      />
                    </div>
                    {err("FA" + l.id)}
                  </div>
                  <button type="button" className="bc-remove" aria-label={"Remove " + (l.name || "category")} onClick={() => setFlexible(flexible.filter((x) => x.id !== l.id))}>
                    Remove
                  </button>
                </li>
              ))}
            </ul>
            {flexible.length < 30 ? (
              <button type="button" className="bc-btn-soft" onClick={() => setFlexible([...flexible, { id: nextId++, name: "", planned: "", actual: "" }])}>
                Add line
              </button>
            ) : null}
          </section>
        </div>

        <div className="bc-results-col">
          <section className="bc-card bc-results" aria-labelledby={uid + "res-h"} aria-live="polite">
            <h2 className="bc-h" id={uid + "res-h"}>
              Your checkup
            </h2>
            {hasErrors ? <p className="bc-error">Fix the amounts marked in red to see your full checkup.</p> : null}
            <dl className="bc-stats">
              <div>
                <dt>Planned total</dt>
                <dd>{money(r.plannedTotalCents)}</dd>
              </div>
              <div>
                <dt>Actual total</dt>
                <dd>{money(r.actualTotalCents)}</dd>
              </div>
              <div className={"bc-drift is-" + r.driftStatus}>
                <dt>Total monthly drift</dt>
                <dd>{driftLabel(r.driftCents)}</dd>
              </div>
              <div>
                <dt>Remaining margin</dt>
                <dd className={r.remainingMarginCents < 0 ? "is-negative" : ""}>{money(r.remainingMarginCents)}</dd>
              </div>
            </dl>
            <p className="bc-verdict">{r.verdict}</p>

            <h3 className="bc-h3">Proposed next budget</h3>
            <p className="bc-help">Every locked bill stays untouched at its exact amount. Flexible categories that drifted more than 5% move to what you actually spent.</p>
            <div className="bc-table-wrap">
              <table className="bc-table">
                <thead>
                  <tr>
                    <th scope="col">Line</th>
                    <th scope="col">Now</th>
                    <th scope="col">Next</th>
                  </tr>
                </thead>
                <tbody>
                  {r.locked.map((l, i) => (
                    <tr key={"L" + i} className="is-locked">
                      <th scope="row">
                        <span className="bc-locked-tag">
                          <LockIcon /> Locked
                        </span>{" "}
                        {l.name}
                      </th>
                      <td>{money(l.cents)}</td>
                      <td>{money(l.cents)}</td>
                    </tr>
                  ))}
                  {r.flexible.map((l, i) => (
                    <tr key={"F" + i} className={l.drifted ? "is-drifted" : ""}>
                      <th scope="row">
                        {l.name}
                        {l.drifted ? <span className="bc-drift-tag">{driftLabel(l.driftCents)}</span> : null}
                      </th>
                      <td>{money(l.plannedCents)}</td>
                      <td>{money(l.proposedCents)}</td>
                    </tr>
                  ))}
                  <tr className="is-total">
                    <th scope="row">Margin with next budget</th>
                    <td colSpan={2}>{money(r.proposedMarginCents)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          <section className="bc-card bc-email" aria-labelledby={uid + "email-h"}>
            <h2 className="bc-h" id={uid + "email-h"}>
              Email me this checkup report
            </h2>
            {sent ? (
              <div className="bc-success" role="status">
                <p>
                  {sent.emailed
                    ? "Your report is on its way to " + email.trim() + ". Check your inbox in a minute or two."
                    : sent.message}
                </p>
                <a className="bc-btn-primary" href={mode === "personal" ? FREE_HREF : "/signup?mode=business&plan=business"}>
                  {mode === "personal" ? "Start free, no card needed" : "Start your 30-day free trial"}
                </a>
              </div>
            ) : (
              <form onSubmit={sendReport} noValidate>
                <p className="bc-help">No password and no card needed. We email you this report and nothing else unless you ask.</p>
                <label className="bc-label" htmlFor={uid + "email"}>
                  Email
                </label>
                <input id={uid + "email"} className="bc-input" type="email" autoComplete="email" maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} required />
                <label className="bc-label" htmlFor={uid + "first"}>
                  First name (optional)
                </label>
                <input id={uid + "first"} className="bc-input" autoComplete="given-name" maxLength={60} value={firstName} onChange={(e) => setFirstName(e.target.value)} />
                <div className="bc-hp" aria-hidden="true">
                  <label htmlFor={uid + "web"}>Website</label>
                  <input id={uid + "web"} tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
                </div>
                {formError ? (
                  <p className="bc-error" role="alert">
                    {formError}
                  </p>
                ) : null}
                <button type="submit" className="bc-btn-primary" disabled={sending}>
                  {sending ? "Sending..." : "Send my report"}
                </button>
                <p className="bc-fine">
                  See our <a href="/privacy">Privacy Policy</a>.
                </p>
              </form>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
