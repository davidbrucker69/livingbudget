"use client";

import { useState } from "react";

interface ProposalItem {
  id: string;
  name: string;
  tag?: string;
  direction: "up" | "down";
  from: string;
  to: string;
  rawTo: string;
  reason: string;
  plainEnglish?: string;
}

const PROPOSALS: ProposalItem[] = [
  {
    id: "income",
    name: "Income",
    direction: "down",
    from: "$6,200.00",
    to: "$5,700.00",
    rawTo: "5700.00",
    reason: "Income averaged $5,700.00 a month, below your plan of $6,200.00.",
  },
  {
    id: "groceries",
    name: "Groceries",
    direction: "up",
    from: "$800.00",
    to: "$930.00",
    rawTo: "930.00",
    reason: "Groceries averaged $930.00 a month over the last 3 months.",
    plainEnglish: "Your grocery spending has run above plan for three months.",
  },
  {
    id: "dining",
    name: "Dining",
    tag: "flexible",
    direction: "down",
    from: "$400.00",
    to: "$320.00",
    rawTo: "320.00",
    reason: "Part of balancing the month after income fell and groceries rose.",
  },
  {
    id: "entertainment",
    name: "Entertainment",
    tag: "flexible",
    direction: "down",
    from: "$200.00",
    to: "$160.00",
    rawTo: "160.00",
    reason: "Part of balancing the month.",
  },
  {
    id: "savings",
    name: "Savings",
    direction: "down",
    from: "$500.00",
    to: "$140.00",
    rawTo: "140.00",
    reason: "Lowered to balance the month, after flexible categories.",
  },
];

const LOCKED_ITEMS = [
  { name: "Rent", amount: "$1,850.00" },
  { name: "Car payment", amount: "$412.00" },
  { name: "Extra debt payment", amount: "$300.00" },
];

type RowDecision =
  | { kind: "accepted"; amount: string; manual: boolean }
  | { kind: "declined" };

function formatMoney(raw: string, fallback: string): string {
  const cleaned = raw.replace(/[^0-9.]/g, "");
  const num = Number.parseFloat(cleaned);
  if (!Number.isFinite(num) || num < 0) return fallback;
  return `$${num.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function ProposalReviewPreview() {
  const [decisions, setDecisions] = useState<Record<string, RowDecision>>({});
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState("");
  const [showPlainEnglish, setShowPlainEnglish] = useState(false);
  const [announcement, setAnnouncement] = useState("");

  const decidedCount = Object.keys(decisions).length;

  function acceptItem(item: ProposalItem) {
    setEditingId(null);
    setDecisions((prev) => ({
      ...prev,
      [item.id]: { kind: "accepted", amount: item.to, manual: false },
    }));
    setAnnouncement(`${item.name} accepted at ${item.to}.`);
  }

  function startEdit(item: ProposalItem) {
    setEditingId(item.id);
    setEditValue(item.rawTo);
    setAnnouncement(`Editing ${item.name} amount.`);
  }

  function saveEdit(e: React.FormEvent, item: ProposalItem) {
    e.preventDefault();
    const formatted = formatMoney(editValue, item.to);
    setEditingId(null);
    setDecisions((prev) => ({
      ...prev,
      [item.id]: { kind: "accepted", amount: formatted, manual: true },
    }));
    setAnnouncement(`${item.name} saved with your amount of ${formatted}.`);
  }

  function declineItem(item: ProposalItem) {
    setEditingId(null);
    setDecisions((prev) => ({
      ...prev,
      [item.id]: { kind: "declined" },
    }));
    setAnnouncement(
      item.id === "dining"
        ? "Dining declined. Living Budget will not suggest this again unless the amount moves enough."
        : `${item.name} declined.`
    );
  }

  function resetItem(item: ProposalItem) {
    setDecisions((prev) => {
      const next = { ...prev };
      delete next[item.id];
      return next;
    });
    setAnnouncement(`${item.name} reset to open.`);
  }

  function resetAll() {
    setDecisions({});
    setEditingId(null);
    setAnnouncement("All example proposals reset.");
  }

  return (
    <div
      className="lp-preview-card lp-review-card"
      aria-label="Example data: interactive proposal review list"
    >
      <div className="lp-preview-head">
        <div className="lp-review-counter-wrap">
          <div className="lp-preview-title">Monthly checkup review</div>
          <span className="lp-counter-pill">{decidedCount} of 5 decided</span>
          {decidedCount > 0 && (
            <button type="button" className="lp-reset-link" onClick={resetAll}>
              Reset all
            </button>
          )}
        </div>
        <span className="lp-example-label">Example data</span>
      </div>

      <div className="lp-review-grid">
        <div className="lp-review-list">
          {PROPOSALS.map((item) => {
            const dec = decisions[item.id];
            const isEditing = editingId === item.id;
            return (
              <div key={item.id} className="lp-review-row">
                <div className="lp-review-row-top">
                  <div className="lp-review-name-group">
                    <span className="lp-review-name">{item.name}</span>
                    {item.tag && <span className="lp-tag-pill">{item.tag}</span>}
                  </div>
                  <div className="lp-review-nums">
                    <span className="lp-num-from">{item.from}</span>
                    <span className="lp-amount-arrow" aria-hidden="true">
                      &#8594;
                    </span>
                    <span className="lp-num-to">{item.to}</span>
                    <span className={`lp-dir-chip ${item.direction === "up" ? "is-up" : "is-down"}`}>
                      <span aria-hidden="true">
                        {item.direction === "up" ? "\u2191" : "\u2193"}
                      </span>{" "}
                      {item.direction === "up" ? "Raise" : "Lower"}
                    </span>
                  </div>
                </div>

                <p className="lp-review-reason">{item.reason}</p>

                {item.plainEnglish && (
                  <div className="lp-explain-wrap">
                    <button
                      type="button"
                      className="lp-explain-toggle"
                      aria-expanded={showPlainEnglish}
                      onClick={() => setShowPlainEnglish((v) => !v)}
                    >
                      {showPlainEnglish
                        ? "Hide plain-English explanation"
                        : "Show plain-English explanation"}
                    </button>
                    {showPlainEnglish && (
                      <div className="lp-explain-box">
                        <span className="lp-explain-tag">Example explanation</span>
                        <p>{item.plainEnglish}</p>
                      </div>
                    )}
                  </div>
                )}

                {!dec && !isEditing && (
                  <div className="lp-action-row is-compact">
                    <button
                      type="button"
                      className="lp-btn-choice is-accept"
                      onClick={() => acceptItem(item)}
                    >
                      Accept
                    </button>
                    <button
                      type="button"
                      className="lp-btn-choice"
                      onClick={() => startEdit(item)}
                    >
                      Change
                    </button>
                    <button
                      type="button"
                      className="lp-btn-choice"
                      onClick={() => declineItem(item)}
                    >
                      Decline
                    </button>
                  </div>
                )}

                {isEditing && (
                  <form className="lp-inline-edit" onSubmit={(e) => saveEdit(e, item)}>
                    <label className="lp-inline-label" htmlFor={`edit-${item.id}`}>
                      Your amount ($)
                    </label>
                    <div className="lp-inline-controls">
                      <input
                        id={`edit-${item.id}`}
                        type="text"
                        inputMode="decimal"
                        className="lp-inline-input"
                        value={editValue}
                        onChange={(e) => setEditValue(e.target.value)}
                      />
                      <button type="submit" className="lp-btn-choice is-accept">
                        Save my amount
                      </button>
                      <button
                        type="button"
                        className="lp-btn-choice"
                        onClick={() => setEditingId(null)}
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                )}

                {dec && dec.kind === "accepted" && (
                  <div className="lp-row-result is-accepted">
                    <span>
                      {dec.manual
                        ? `Saved with your amount: ${dec.amount}`
                        : `Accepted: ${dec.amount}`}
                    </span>
                    <button
                      type="button"
                      className="lp-reset-link"
                      onClick={() => resetItem(item)}
                    >
                      Undo
                    </button>
                  </div>
                )}

                {dec && dec.kind === "declined" && (
                  <div className="lp-row-result is-declined">
                    <span>
                      {item.id === "dining"
                        ? "Declined. Living Budget will not suggest this again unless the amount moves enough."
                        : "Declined. Kept at your current plan."}
                    </span>
                    <button
                      type="button"
                      className="lp-reset-link"
                      onClick={() => resetItem(item)}
                    >
                      Undo
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <aside className="lp-locked-panel" aria-label="Locked commitments never changed">
          <div className="lp-locked-panel-head">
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
            <span>Locked, never changed</span>
          </div>
          <ul className="lp-locked-list">
            {LOCKED_ITEMS.map((item) => (
              <li key={item.name}>
                <span>{item.name}</span>
                <span className="lp-tabular">{item.amount}</span>
              </li>
            ))}
          </ul>
          <p className="lp-locked-note">
            Proposals balance around locked bills. Locked amounts stay untouched.
          </p>
        </aside>
      </div>

      <div className="lp-sr-only" aria-live="polite">
        {announcement}
      </div>
    </div>
  );
}
