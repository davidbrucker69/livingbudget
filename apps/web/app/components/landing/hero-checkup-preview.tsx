"use client";

import { useState } from "react";

type Mode = "personal" | "business";
type Decision =
  | { kind: "open" }
  | { kind: "accepted"; amount: string; manual: boolean }
  | { kind: "declined" };

function formatMoneyInput(raw: string, fallback: string): string {
  const cleaned = raw.replace(/[^0-9.]/g, "");
  const num = Number.parseFloat(cleaned);
  if (!Number.isFinite(num) || num < 0) return fallback;
  return num.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function HeroCheckupPreview() {
  const [mode, setMode] = useState<Mode>("personal");
  const [personalDecision, setPersonalDecision] = useState<Decision>({ kind: "open" });
  const [businessDecision, setBusinessDecision] = useState<Decision>({ kind: "open" });
  const [editing, setEditing] = useState(false);
  const [draftAmount, setDraftAmount] = useState("930.00");
  const [announcement, setAnnouncement] = useState("");

  const isPersonal = mode === "personal";
  const decision = isPersonal ? personalDecision : businessDecision;
  const setDecision = isPersonal ? setPersonalDecision : setBusinessDecision;

  const defaultProposed = isPersonal ? "930.00" : "32000.00";
  const defaultProposedFormatted = isPersonal ? "930.00" : "32,000.00";

  function switchMode(next: Mode) {
    setMode(next);
    setEditing(false);
    setDraftAmount(next === "personal" ? "930.00" : "32000.00");
    setAnnouncement(
      next === "personal"
        ? "Switched example preview to Personal budget checkup."
        : "Switched example preview to Business budget checkup."
    );
  }

  function handleAccept() {
    setEditing(false);
    setDecision({ kind: "accepted", amount: defaultProposedFormatted, manual: false });
    setAnnouncement(
      isPersonal
        ? "Accepted Groceries proposal. Version 8 saved today. Groceries is now $930.00."
        : "Accepted Overhead line proposal. Version 8 saved today. Overhead line is now $32,000.00."
    );
  }

  function handleStartEdit() {
    setDraftAmount(defaultProposed);
    setEditing(true);
    setAnnouncement("Editing proposed amount.");
  }

  function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    const formatted = formatMoneyInput(draftAmount, defaultProposedFormatted);
    setEditing(false);
    setDecision({ kind: "accepted", amount: formatted, manual: true });
    setAnnouncement(`Accepted with your amount of $${formatted}. Saved as your change.`);
  }

  function handleDecline() {
    setEditing(false);
    setDecision({ kind: "declined" });
    setAnnouncement("Declined. We will remember this.");
  }

  function handleReset() {
    setEditing(false);
    setDecision({ kind: "open" });
    setDraftAmount(defaultProposed);
    setAnnouncement("Example proposal reset to open state.");
  }

  return (
    <div
      className="lp-preview-card lp-hero-preview"
      aria-label="Example data: interactive Living Budget checkup preview"
    >
      <div className="lp-preview-head">
        <div className="lp-preview-title">Budget checkup</div>
        <span className="lp-example-label">Example data</span>
      </div>

      <div className="lp-segmented" role="tablist" aria-label="Example data view">
        <button
          type="button"
          role="tab"
          aria-selected={isPersonal}
          className={`lp-seg-btn${isPersonal ? " is-active" : ""}`}
          onClick={() => switchMode("personal")}
        >
          Personal
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={!isPersonal}
          className={`lp-seg-btn${!isPersonal ? " is-active" : ""}`}
          onClick={() => switchMode("business")}
        >
          Business
        </button>
      </div>

      <div className="lp-proposal-box" role="tabpanel">
        <div className="lp-proposal-row-top">
          <div className="lp-proposal-name">{isPersonal ? "Groceries" : "Overhead line"}</div>
          <span className="lp-dir-chip is-up">
            <span aria-hidden="true">&#8593;</span> Raise
          </span>
        </div>

        <div className="lp-amounts-row">
          <div className="lp-amount-col">
            <span className="lp-amount-label">{isPersonal ? "Plan" : "Plan (yearly)"}</span>
            <span className="lp-amount-val">{isPersonal ? "$800.00" : "$28,000.00"}</span>
          </div>
          <span className="lp-amount-arrow" aria-hidden="true">
            &#8594;
          </span>
          <div className="lp-amount-col">
            <span className="lp-amount-label">Proposed</span>
            <span className="lp-amount-val is-proposed">
              {isPersonal ? "$930.00" : "$32,000.00"}
            </span>
          </div>
        </div>

        <p className="lp-reason-text">
          <strong>Why:</strong>{" "}
          {isPersonal
            ? "Groceries averaged $930.00 a month over the last 3 months. Your plan is $800.00."
            : "This line spent $9,000.00 from January to March, a pace of $3,000.00 a month. Projected from recent pace: $32,000.00."}
        </p>

        {decision.kind === "open" && !editing && (
          <div className="lp-action-row">
            <button type="button" className="lp-btn-choice is-accept" onClick={handleAccept}>
              Accept
            </button>
            <button type="button" className="lp-btn-choice" onClick={handleStartEdit}>
              Change
            </button>
            <button type="button" className="lp-btn-choice" onClick={handleDecline}>
              Decline
            </button>
          </div>
        )}

        {editing && (
          <form className="lp-inline-edit" onSubmit={handleSaveEdit}>
            <label className="lp-inline-label" htmlFor="hero-edit-amount">
              Your amount ($)
            </label>
            <div className="lp-inline-controls">
              <input
                id="hero-edit-amount"
                type="text"
                inputMode="decimal"
                className="lp-inline-input"
                value={draftAmount}
                onChange={(e) => setDraftAmount(e.target.value)}
              />
              <button type="submit" className="lp-btn-choice is-accept">
                Save my amount
              </button>
              <button
                type="button"
                className="lp-btn-choice"
                onClick={() => setEditing(false)}
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        {decision.kind === "accepted" && (
          <div className="lp-status-box is-accepted">
            <div className="lp-status-head">
              <span className="lp-status-badge">
                {decision.manual ? "Accepted with your amount" : "Accepted"}
              </span>
              <button type="button" className="lp-reset-link" onClick={handleReset}>
                Reset
              </button>
            </div>
            <p className="lp-status-detail">
              {decision.manual
                ? `Accepted with your amount. Saved as your change ($${decision.amount}).`
                : isPersonal
                  ? `Version 8 saved today. Groceries is now $${decision.amount}.`
                  : `Version 8 saved today. Overhead line is now $${decision.amount}.`}
            </p>
          </div>
        )}

        {decision.kind === "declined" && (
          <div className="lp-status-box is-declined">
            <div className="lp-status-head">
              <span className="lp-status-badge is-muted">Declined</span>
              <button type="button" className="lp-reset-link" onClick={handleReset}>
                Reset
              </button>
            </div>
            <p className="lp-status-detail">Declined. We will remember this.</p>
          </div>
        )}
      </div>

      <div className="lp-locked-row">
        <div className="lp-locked-left">
          <svg
            className="lp-lock-icon"
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <rect x="4" y="11" width="16" height="10" rx="2" />
            <path d="M8 11V7a4 4 0 0 1 8 0v4" />
          </svg>
          <div>
            <div className="lp-locked-name">
              {isPersonal ? "Rent (locked)" : "Estimates already sent (locked)"}
            </div>
            <div className="lp-locked-sub">
              {isPersonal ? "No change proposed" : "Stay as they were"}
            </div>
          </div>
        </div>
        <div className="lp-locked-right">
          {isPersonal ? (
            <span className="lp-locked-val">$1,850.00</span>
          ) : (
            <span className="lp-locked-pill">Locked</span>
          )}
        </div>
      </div>

      <div className="lp-version-foot">
        <span>
          {decision.kind === "accepted" ? "Version 8 saved today" : "Version 7 active"}
        </span>
        <span>{isPersonal ? "3-month checkup" : "Q1 books checkup"}</span>
      </div>

      <div className="lp-sr-only" aria-live="polite">
        {announcement}
      </div>
    </div>
  );
}
