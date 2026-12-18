"use client";

import { useState } from "react";

type Tab = "personal" | "business";
type RefreshOption = "later-date" | "higher-monthly" | "lower-target";

export function VersionTimelinePreview() {
  const [tab, setTab] = useState<Tab>("personal");
  const [showRefresh, setShowRefresh] = useState(false);
  const [selectedOption, setSelectedOption] = useState<RefreshOption>("later-date");
  const [announcement, setAnnouncement] = useState("");
  const isBusiness = tab === "business";

  function switchTab(next: Tab) {
    setTab(next);
    setAnnouncement(
      next === "personal"
        ? "Showing Personal version timeline effects."
        : "Showing Business version timeline effects."
    );
  }

  return (
    <div
      className="lp-versions-grid"
      aria-label="Example data: dated version history and downstream effects"
    >
      <div className="lp-preview-card lp-timeline-card">
        <div className="lp-preview-head">
          <div className="lp-preview-title">Dated versions</div>
          <span className="lp-example-label">Example data</span>
        </div>

        <ol className="lp-timeline">
          <li className="lp-timeline-item">
            <div className="lp-timeline-dot" aria-hidden="true" />
            <div className="lp-timeline-body">
              <div className="lp-timeline-meta">
                <span className="lp-version-tag">Version 6</span>
                <span className="lp-timeline-date">Nov 12</span>
              </div>
              <p className="lp-timeline-text">
                {isBusiness ? "Shop overhead set to $2,400.00" : "Groceries set to $800.00"}
              </p>
            </div>
          </li>

          <li className="lp-timeline-item">
            <div className="lp-timeline-dot" aria-hidden="true" />
            <div className="lp-timeline-body">
              <div className="lp-timeline-meta">
                <span className="lp-version-tag">Version 7</span>
                <span className="lp-timeline-date">Dec 10</span>
              </div>
              <p className="lp-timeline-text">
                {isBusiness ? "Crew fuel lowered to $1,150.00" : "Dining lowered to $380.00"}
              </p>
            </div>
          </li>

          <li className="lp-timeline-item is-current">
            <div className="lp-timeline-dot is-current" aria-hidden="true" />
            <div className="lp-timeline-body">
              <div className="lp-timeline-meta">
                <span className="lp-version-tag is-current">Version 8</span>
                <span className="lp-timeline-date">Today</span>
              </div>
              <p className="lp-timeline-text">
                <strong>
                  {isBusiness ? "Materials raised to $6,800.00" : "Groceries raised to $930.00"}
                </strong>
              </p>
              <p className="lp-timeline-reason">
                {isBusiness
                  ? "Reason: averaged $6,800.00 over 3 months of books."
                  : "Reason: averaged $930.00 over 3 months."}
              </p>
            </div>
          </li>
        </ol>
      </div>

      <div className="lp-preview-card lp-effects-card">
        <div className="lp-preview-head">
          <div className="lp-preview-title">What changes next</div>
          <span className="lp-example-label">Example data</span>
        </div>

        <div className="lp-segmented" role="tablist" aria-label="Downstream effects view">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "personal"}
            className={`lp-seg-btn${tab === "personal" ? " is-active" : ""}`}
            onClick={() => switchTab("personal")}
          >
            Personal
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "business"}
            className={`lp-seg-btn${tab === "business" ? " is-active" : ""}`}
            onClick={() => switchTab("business")}
          >
            Business
          </button>
        </div>

        {tab === "personal" ? (
          <div className="lp-effect-body" role="tabpanel">
            <p className="lp-effect-copy">
              Future months use Version 8. Locked bills are copied unchanged. Saved plans built
              on Version 7 are marked out of date, and you choose whether to refresh them.
            </p>

            <div className="lp-goal-card">
              <div className="lp-goal-head">
                <div>
                  <div className="lp-goal-name">Vacation plan</div>
                  <div className="lp-goal-target">Target: $3,000.00 by July 31</div>
                </div>
                <span className="lp-outdated-chip">Built on Version 7</span>
              </div>

              <button
                type="button"
                className="lp-btn-choice"
                aria-expanded={showRefresh}
                onClick={() => setShowRefresh((v) => !v)}
              >
                {showRefresh ? "Hide refresh choices" : "See refresh choices"}
              </button>

              {showRefresh && (
                <div className="lp-refresh-options">
                  <p className="lp-refresh-prompt">Choose how to update this plan for Version 8:</p>
                  <div className="lp-refresh-radios" role="radiogroup" aria-label="Refresh options">
                    <button
                      type="button"
                      role="radio"
                      aria-checked={selectedOption === "later-date"}
                      className={`lp-refresh-opt${selectedOption === "later-date" ? " is-selected" : ""}`}
                      onClick={() => setSelectedOption("later-date")}
                    >
                      Keep $3,000.00 target with a later date
                    </button>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={selectedOption === "higher-monthly"}
                      className={`lp-refresh-opt${selectedOption === "higher-monthly" ? " is-selected" : ""}`}
                      onClick={() => setSelectedOption("higher-monthly")}
                    >
                      Use a higher monthly amount from another category
                    </button>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={selectedOption === "lower-target"}
                      className={`lp-refresh-opt${selectedOption === "lower-target" ? " is-selected" : ""}`}
                      onClick={() => setSelectedOption("lower-target")}
                    >
                      Keep July 31 with a lower target amount
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="lp-effect-body" role="tabpanel">
            <p className="lp-effect-copy">
              New estimates use the updated rates. Estimates you already sent stay as they were.
              Draft estimates are marked out of date.
            </p>

            <ul className="lp-biz-effects">
              <li>
                <span className="lp-biz-status is-new">New estimates</span>
                <span>Use Version 8 labor rates, overhead shares, and item prices.</span>
              </li>
              <li>
                <span className="lp-biz-status is-locked">Sent estimates</span>
                <span>Stay locked with the exact rates on the day you sent them.</span>
              </li>
              <li>
                <span className="lp-biz-status is-draft">Draft estimates</span>
                <span>Marked out of date so you can refresh them when you choose.</span>
              </li>
            </ul>
          </div>
        )}

        <div className="lp-sr-only" aria-live="polite">
          {announcement}
        </div>
      </div>
    </div>
  );
}
