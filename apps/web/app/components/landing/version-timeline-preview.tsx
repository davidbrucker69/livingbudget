"use client";

import { useState } from "react";

type Mode = "personal" | "business";

interface VersionItem {
  id: string;
  version: string;
  date: string;
  label: string;
  summary: string;
  note: string;
  rows: { name: string; status?: string; amount: string; delta?: string }[];
  total: string;
}

const DATA: Record<Mode, VersionItem[]> = {
  personal: [
    {
      id: "p-v1",
      version: "Version 1",
      date: "Jan 1",
      label: "Starting plan",
      summary: "Baseline household budget built from 12 months of uploaded bank CSV or Excel history.",
      note: "Rent is marked as a fixed bill. No checkup proposal can ever change it.",
      rows: [
        { name: "Rent", status: "Fixed bill", amount: "$1,850.00" },
        { name: "Dining out", amount: "$240.00" },
        { name: "Car maintenance", amount: "$120.00" },
        { name: "Utilities", amount: "$215.00" },
      ],
      total: "$2,425.00",
    },
    {
      id: "p-v2",
      version: "Version 2",
      date: "Mar 14",
      label: "Dining out adjusted",
      summary: "Accepted proposal after the 3-month dining average climbed to $310.00.",
      note: "January and February stay measured against Version 1. March forward uses Version 2.",
      rows: [
        { name: "Rent", status: "Fixed bill", amount: "$1,850.00" },
        { name: "Dining out", status: "Updated", amount: "$310.00", delta: "+$70.00" },
        { name: "Car maintenance", amount: "$120.00" },
        { name: "Utilities", amount: "$215.00" },
      ],
      total: "$2,495.00",
    },
    {
      id: "p-v3",
      version: "Version 3",
      date: "Jun 2",
      label: "Car fund raised",
      summary: "Custom amount saved after two repair bills pushed the 6-month average up.",
      note: "Every change carries the date, the trigger, and your exact approval.",
      rows: [
        { name: "Rent", status: "Fixed bill", amount: "$1,850.00" },
        { name: "Dining out", amount: "$310.00" },
        { name: "Car maintenance", status: "Your amount", amount: "$185.00", delta: "+$65.00" },
        { name: "Utilities", amount: "$215.00" },
      ],
      total: "$2,560.00",
    },
  ],
  business: [
    {
      id: "b-v1",
      version: "Version 1",
      date: "Jan 1",
      label: "Operating baseline",
      summary: "Annual operating plan built from 12 months of ledger history.",
      note: "Shop overhead is locked to lease and insurance commitments.",
      rows: [
        { name: "Shop overhead", status: "Fixed bill", amount: "$4,200.00" },
        { name: "Crew fuel", amount: "$1,850.00" },
        { name: "Materials", amount: "$6,400.00" },
        { name: "Equipment reserve", amount: "$950.00" },
      ],
      total: "$13,400.00",
    },
    {
      id: "b-v2",
      version: "Version 2",
      date: "Apr 6",
      label: "Fuel rate updated",
      summary: "Diesel and route expansion moved 90-day crew fuel to $2,240.00/mo.",
      note: "Earlier versions stay saved, so you can still see the rates that were live then.",
      rows: [
        { name: "Shop overhead", status: "Fixed bill", amount: "$4,200.00" },
        { name: "Crew fuel", status: "Updated", amount: "$2,240.00", delta: "+$390.00" },
        { name: "Materials", amount: "$6,400.00" },
        { name: "Equipment reserve", amount: "$950.00" },
      ],
      total: "$13,790.00",
    },
    {
      id: "b-v3",
      version: "Version 3",
      date: "Jul 19",
      label: "Supplier increase",
      summary: "Materials raised to $7,150.00 after supplier price hikes crossed threshold.",
      note: "Full audit trail kept by version so job-costing never loses historical rates.",
      rows: [
        { name: "Shop overhead", status: "Fixed bill", amount: "$4,200.00" },
        { name: "Crew fuel", amount: "$2,240.00" },
        { name: "Materials", status: "Updated", amount: "$7,150.00", delta: "+$750.00" },
        { name: "Equipment reserve", amount: "$950.00" },
      ],
      total: "$14,540.00",
    },
  ],
};

function LockIcon() {
  return (
    <svg className="ed-tag-lock-icon" viewBox="0 0 16 16" width="12" height="12" aria-hidden="true" focusable="false">
      <rect x="3" y="7" width="10" height="7" rx="1.6" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <path d="M5.4 7V5.2a2.6 2.6 0 0 1 5.2 0V7" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export function VersionTimelinePreview({ lockedMode }: { lockedMode?: Mode }) {
  const [mode, setMode] = useState<Mode>(lockedMode ?? "personal");
  const [index, setIndex] = useState(1);

  const versions = DATA[mode];
  const current = versions[index] ?? versions[0]!;

  function switchMode(next: Mode) {
    setMode(next);
    setIndex(1);
  }

  return (
    <div className="ed-ver-wrap">
      <div className="ed-ver-intro-block">
        <h3>See how your budget updates over time</h3>
        <p>
          {lockedMode
            ? "Click a dated version to see one line change while earlier versions stay saved."
            : "Pick Personal or Business, then click a dated version to see one line change while earlier versions stay saved."}
        </p>
      </div>

      <div className="ed-ver-widget">
        <div className="ed-ver-topbar">
          {lockedMode ? (
            <span className="ed-ver-hint">{lockedMode === "business" ? "Business versions" : "Personal versions"}</span>
          ) : (
            <div className="ed-mode-switch" role="tablist" aria-label="Budget example type">
              <button
                type="button"
                role="tab"
                aria-selected={mode === "personal"}
                className={mode === "personal" ? "ed-mode-btn is-active" : "ed-mode-btn"}
                onClick={() => switchMode("personal")}
              >
                Personal
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === "business"}
                className={mode === "business" ? "ed-mode-btn is-active" : "ed-mode-btn"}
                onClick={() => switchMode("business")}
              >
                Business
              </button>
            </div>
          )}
          <span className="ed-ver-hint">Click any version to compare changes</span>
        </div>

        <div className="ed-ver-grid">
          <div className="ed-ver-list" role="group" aria-label="Dated budget versions">
            {versions.map((v, i) => (
              <button
                key={v.id}
                type="button"
                className={i === index ? "ed-ver-step is-active" : "ed-ver-step"}
                onClick={() => setIndex(i)}
                aria-current={i === index ? "true" : undefined}
              >
                <span className="ed-ver-step-code">
                  {v.version} · {v.date}
                </span>
                <span className="ed-ver-step-title">{v.label}</span>
                <span className="ed-ver-step-total">{v.total}/mo</span>
              </button>
            ))}
          </div>

          <div className="ed-ver-detail" aria-live="polite">
            <div className="ed-ver-detail-head">
              <span className="ed-ver-detail-code">
                {current.version} · {current.date}
              </span>
              <span className="ed-ver-detail-total">{current.total} / mo</span>
            </div>
            <p className="ed-ver-summary">{current.summary}</p>

            <div className="ed-ver-table">
              {current.rows.map((row) => (
                <div
                  key={row.name}
                  className={row.delta ? "ed-ver-row is-changed" : "ed-ver-row"}
                >
                  <span className="ed-ver-row-name">
                    {row.name}
                    {row.status ? (
                      <span
                        className={
                          row.status === "Fixed bill" ? "ed-tag is-lock" : "ed-tag is-ok"
                        }
                      >
                        {row.status === "Fixed bill" ? <LockIcon /> : null}
                        {row.status}
                      </span>
                    ) : null}
                  </span>
                  <span className="ed-ver-row-val">
                    {row.delta ? <span className="ed-delta">{row.delta}</span> : null}
                    <span>{row.amount}</span>
                  </span>
                </div>
              ))}
            </div>

            <p className="ed-ver-note">{current.note}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
