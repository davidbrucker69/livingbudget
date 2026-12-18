"use client";

import { useState } from "react";

type Decision =
  | { kind: "pending" }
  | { kind: "accepted"; amount: number; version: string }
  | { kind: "custom"; amount: number; version: string }
  | { kind: "declined" };

function fmt(n: number): string {
  return "$" + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

const RENT = 1850;
const UTILITIES = 215;
const BASE_GROCERIES = 800;
const PROPOSED_GROCERIES = 930;

export function HeroCheckupPreview() {
  const [decision, setDecision] = useState<Decision>({ kind: "pending" });
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("880.00");

  const activeGroceries =
    decision.kind === "accepted" || decision.kind === "custom"
      ? decision.amount
      : BASE_GROCERIES;

  const monthlyTotal = RENT + activeGroceries + UTILITIES;
  const versionTag =
    decision.kind === "accepted" || decision.kind === "custom" ? decision.version : "v3";

  function handleSaveCustom(e: React.FormEvent) {
    e.preventDefault();
    const parsed = Number(draft.replace(/[^0-9.]/g, ""));
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    const rounded = Math.round(parsed * 100) / 100;
    setDecision({ kind: "custom", amount: rounded, version: "v4" });
    setEditing(false);
  }

  function handleReset() {
    setDecision({ kind: "pending" });
    setEditing(false);
    setDraft("880.00");
  }

  return (
    <div className="ed-ledger" aria-label="Interactive Living Budget checkup example">
      <div className="ed-ledger-head">
        <div className="ed-ledger-title">
          <span className="ed-live-dot" aria-hidden="true" />
          <span>Monthly checkup</span>
        </div>
        <div className="ed-ledger-meta">
          <span>EXAMPLE</span>
          <span className="ed-sep" aria-hidden="true">/</span>
          <span className="ed-ver-badge">{versionTag.toUpperCase()}</span>
        </div>
      </div>

      <div className="ed-ledger-rows" role="table" aria-label="Monthly budget lines">
        <div className="ed-ledger-row is-locked" role="row">
          <div className="ed-row-left" role="cell">
            <span className="ed-row-name">Rent</span>
            <span className="ed-tag is-lock">LOCKED</span>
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
            {decision.kind === "pending" && <span className="ed-tag is-drift">DRIFT +$130.00</span>}
            {decision.kind === "accepted" && <span className="ed-tag is-ok">ACCEPTED</span>}
            {decision.kind === "custom" && <span className="ed-tag is-ok">YOUR AMOUNT</span>}
            {decision.kind === "declined" && <span className="ed-tag is-muted">DECLINED</span>}
          </div>
          <div className="ed-row-num" role="cell">
            {decision.kind === "pending" ? (
              <span className="ed-diff">
                <span className="ed-old">{fmt(BASE_GROCERIES)}</span>
                <span className="ed-arrow" aria-hidden="true">
                  -&gt;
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
            <span className="ed-tag is-muted">ON TRACK</span>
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
          <strong>Why:</strong> Groceries averaged {fmt(PROPOSED_GROCERIES)} a month over the last
          3 months (+16.3% over your {fmt(BASE_GROCERIES)} plan).
        </p>

        {decision.kind === "pending" && !editing && (
          <div className="ed-action-row">
            <button
              type="button"
              className="ed-btn-accept"
              onClick={() =>
                setDecision({ kind: "accepted", amount: PROPOSED_GROCERIES, version: "v4" })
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
              <span>Your monthly amount ($)</span>
              <input
                type="text"
                inputMode="decimal"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                aria-label="Custom monthly groceries amount"
              />
            </label>
            <div className="ed-custom-btns">
              <button type="submit" className="ed-btn-accept">
                Save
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
              <strong>Version 4 saved.</strong> Groceries set to {fmt(decision.amount)}. Rent stays
              locked at {fmt(RENT)}.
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
