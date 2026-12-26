"use client";

import { useState, type ReactNode } from "react";

export interface Dial {
  id: string;
  name: string;
  /** How far round, 0 to 100, or null when there is nothing to measure against. */
  percent: number | null;
  value: string;
  of: string;
  note: string;
  card: ReactNode;
}

/** The income dials. One click on a dial opens its card below; a second click closes it. */
export function Dials({ dials, start }: { dials: Dial[]; start: string }) {
  const [open, setOpen] = useState<string | null>(start);
  return (
    <>
      <div className="dials">
        {dials.map((d) => (
          <button key={d.id} type="button" className="dial" aria-expanded={open === d.id} aria-controls={`dial-card-${d.id}`} onClick={() => setOpen(open === d.id ? null : d.id)}>
            <span className="dial-name">{d.name}</span>
            <span className="dial-face">
              <svg viewBox="0 0 160 88" aria-hidden="true">
                <path d="M12 80 A68 68 0 0 1 148 80" className="dial-track" />
                {d.percent ? <path d="M12 80 A68 68 0 0 1 148 80" className="dial-fill" pathLength={100} strokeDasharray={`${Math.min(d.percent, 100)} 200`} /> : null}
              </svg>
              <span className={d.value.length > 9 ? "dial-value long" : "dial-value"}>{d.value}</span>
            </span>
            <span className="dial-of">{d.of}</span>
            <span className="muted dial-note">{d.note}</span>
            <span className="dial-cta">{open === d.id ? "Close" : "See detail"}</span>
          </button>
        ))}
      </div>
      {dials.map((d) => (
        <section key={d.id} id={`dial-card-${d.id}`} className="card dial-card" aria-label={d.name} hidden={open !== d.id}>
          {d.card}
        </section>
      ))}
    </>
  );
}
