"use client";

import { useState } from "react";
import { PERSONAL_CHECKUP, personalCheckupTotal } from "@/lib/checkup-total";
import { parseCheckupAmount } from "@/lib/checkup-amount";

type Decision =
  | { kind: "pending" }
  | { kind: "accepted"; amount: number; version: string }
  | { kind: "custom"; amount: number; version: string }
  | { kind: "declined" };

function fmt(n: number): string {
  return "$" + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

const RENT = PERSONAL_CHECKUP.rent;
const UTILITIES = PERSONAL_CHECKUP.utilities;
const BASE_GROCERIES = PERSONAL_CHECKUP.groceries;
const PROPOSED_GROCERIES = PERSONAL_CHECKUP.proposedGroceries;

function LockIcon() {
  return (
    <svg className="ed-tag-lock-icon" viewBox="0 0 16 16" width="12" height="12" aria-hidden="true" focusable="false">
      <rect x="3" y="7" width="10" height="7" rx="1.6" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <path d="M5.4 7V5.2a2.6 2.6 0 0 1 5.2 0V7" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export function HeroCheckupPreview() {
  const [decision, setDecision] = useState<Decision>({ kind: "pending" });
  const [editing, setEditing] = useState(false);
  const [amountError, setAmountError] = useState<string | null>(null);
  const [draft, setDraft] = useState("930.00");

  const activeGroceries =
    decision.kind === "accepted" || decision.kind === "custom"
      ? decision.amount
      : BASE_GROCERIES;

  const monthlyTotal = personalCheckupTotal(activeGroceries);
  const versionLabel =
    decision.kind === "accepted" || decision.kind === "custom" ? decision.version : "Version 3";

  function handleSaveCustom(e: React.FormEvent) {
    e.preventDefault();
    const parsed = parseCheckupAmount(draft);
    if (!parsed.ok) {
      setAmountError(parsed.error);
      return;
    }
    setAmountError(null);
    const rounded = parsed.amount;
    setDecision({ kind: "custom", amount: rounded, version: "Version 4" });
    setEditing(false);
  }

  function handleReset() {
    setDecision({ kind: "pending" });
    setEditing(false);
    setAmountError(null);
    setDraft("930.00");
  }

  return (
    <div className="ed-ledger" role="group" aria-label="Interactive Living Budget monthly checkup example">
      <div className="ed-ledger-head">
        <div className="ed-ledger-title-row">
          <div className="ed-ledger-title">
            <span className="ed-live-dot" aria-hidden="true" />
            <span>Try a live example: a monthly checkup</span>
          </div>
          <span className="ed-ver-badge">{versionLabel}</span>
        </div>
        <p className="ed-ledger-intro">
          Groceries ran $130.00 over plan for three months. See how Living Budget proposes an
          update and lets you decide.
        </p>
      </div>

      <div className="ed-ledger-rows" role="table" aria-label="Example monthly budget lines">
        <div className="ed-ledger-row is-locked" role="row">
          <div className="ed-row-left" role="cell">
            <span className="ed-row-name">Rent</span>
            <span className="ed-tag is-lock"><LockIcon />Fixed bill</span>
          </div>
          <div className="ed-row-num" role="cell">
            {fmt(RENT)}
          </div>
        </div>

        <div
          className={
            "ed-ledger-row is-focus" +
            (decision.kind === "accepted" || decision.kind === "custom" ? " is-updated" : "") +
            (decision.kind === "declined" ? " is-kept" : "")
          }
          role="row"
        >
          <div className="ed-row-left" role="cell">
            <span className="ed-row-name">Groceries</span>
            {decision.kind === "pending" && (
              <span className="ed-tag is-drift">Over by $130.00/mo</span>
            )}
            {decision.kind === "accepted" && <span className="ed-tag is-ok">Updated</span>}
            {decision.kind === "custom" && <span className="ed-tag is-ok">Your amount</span>}
            {decision.kind === "declined" && <span className="ed-tag is-muted">Declined</span>}
          </div>
          <div className="ed-row-num" role="cell">
            {decision.kind === "pending" ? (
              <span className="ed-diff">
                <span className="ed-old">{fmt(BASE_GROCERIES)}</span>
                <span className="ed-arrow" aria-hidden="true">
                  →
                </span>
                <span className="ed-new">{fmt(PROPOSED_GROCERIES)}</span>
              </span>
            ) : (
              <span className={decision.kind === "declined" ? "" : "ed-new"}>
                {fmt(activeGroceries)}
              </span>
            )}
          </div>
        </div>

        <div className="ed-ledger-row" role="row">
          <div className="ed-row-left" role="cell">
            <span className="ed-row-name">Utilities</span>
            <span className="ed-tag is-muted">On track</span>
          </div>
          <div className="ed-row-num" role="cell">
            {fmt(UTILITIES)}
          </div>
        </div>

        <div className="ed-ledger-row is-total" role="row">
          <div className="ed-row-left" role="cell">
            <span>Monthly total</span>
          </div>
          <div className="ed-row-num" role="cell">
            {fmt(monthlyTotal)}
          </div>
        </div>
      </div>

      <div className="ed-proposal-box" aria-live="polite">
        <p className="ed-proposal-why">
          <strong>Why we proposed this:</strong> Groceries averaged {fmt(PROPOSED_GROCERIES)} a
          month over the last 3 months (+16.3% over your {fmt(BASE_GROCERIES)} plan).
        </p>

        {decision.kind === "pending" && !editing && (
          <div className="ed-action-row">
            <button
              type="button"
              className="ed-btn-accept"
              onClick={() =>
                setDecision({ kind: "accepted", amount: PROPOSED_GROCERIES, version: "Version 4" })
              }
            >
              Accept {fmt(PROPOSED_GROCERIES)}
            </button>
            <button
              type="button"
              className="ed-btn-outline"
              onClick={() => setEditing(true)}
            >
              Change
            </button>
            <button
              type="button"
              className="ed-btn-outline"
              onClick={() => setDecision({ kind: "declined" })}
            >
              Decline
            </button>
          </div>
        )}

        {editing && (
          <form className="ed-custom-form" onSubmit={handleSaveCustom}>
            <label className="ed-custom-label">
              <span>Enter your monthly groceries amount ($)</span>
              <input
                type="text"
                inputMode="decimal"
                value={draft}
                onChange={(e) => {
                  setDraft(e.target.value);
                  if (amountError) setAmountError(null);
                }}
                aria-invalid={amountError ? true : undefined}
                aria-describedby={amountError ? "personal-amount-error" : undefined}
                aria-label="Custom monthly groceries amount"
              />
            </label>
            {amountError ? (
              <p className="ed-custom-error" id="personal-amount-error" role="alert">
                {amountError}
              </p>
            ) : null}
            <div className="ed-custom-btns">
              <button type="submit" className="ed-btn-accept">
                Save my amount
              </button>
              <button
                type="button"
                className="ed-btn-outline"
                onClick={() => setEditing(false)}
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        {decision.kind === "accepted" && (
          <div className="ed-status-bar is-ok">
            <span>
              <strong>Version 4 saved.</strong> Groceries is now {fmt(decision.amount)}. Rent stays
              fixed at {fmt(RENT)}.
            </span>
            <button type="button" className="ed-reset-link" onClick={handleReset}>
              Reset
            </button>
          </div>
        )}

        {decision.kind === "custom" && (
          <div className="ed-status-bar is-ok">
            <span>
              <strong>Version 4 saved.</strong> Your custom figure of {fmt(decision.amount)} is now
              live.
            </span>
            <button type="button" className="ed-reset-link" onClick={handleReset}>
              Reset
            </button>
          </div>
        )}

        {decision.kind === "declined" && (
          <div className="ed-status-bar is-kept">
            <span>
              <strong>Kept at {fmt(BASE_GROCERIES)}.</strong> Decline remembered. We will not ask
              again unless spending moves further.
            </span>
            <button type="button" className="ed-reset-link" onClick={handleReset}>
              Reset
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
