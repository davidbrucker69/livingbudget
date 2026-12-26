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
  /** The card behind the dial, or where a dial with nothing in it yet starts. */
  card: ReactNode | { href: string; cta: string };
  /** The dial's own color. It names the dial and never means good or bad; the words do that. */
  tone?: "teal" | "violet" | "amber" | "blue";
}

const isStart = (c: Dial["card"]): c is { href: string; cta: string } => typeof c === "object" && c !== null && "href" in c;

/** A row of dials. One click on a dial opens its card below; a second click closes it. */
export function Dials({ dials, start }: { dials: Dial[]; start: string | null }) {
  const [open, setOpen] = useState<string | null>(start);
  return (
    <>
      <div className={dials.length === 3 ? "dials three" : "dials"}>
        {dials.map((d) => {
          const tone = d.tone ? ` tone-${d.tone}` : "";
          const face = (
            <>
              <span className="dial-name">{d.name}</span>
              <span className="dial-face">
                <svg viewBox="0 0 160 88" aria-hidden="true">
                  <path d="M12 80 A68 68 0 0 1 148 80" className="dial-track" />
                  {d.percent ? <path d="M12 80 A68 68 0 0 1 148 80" className="dial-fill" pathLength={100} strokeDasharray={`${Math.min(d.percent, 100)} 200`} /> : null}
                </svg>
                <span className={d.value.length > 9 ? "dial-value long" : "dial-value"}>{d.value}</span>
              </span>
              {d.of ? <span className="dial-of">{d.of}</span> : null}
              <span className="muted dial-note">{d.note}</span>
            </>
          );
          return isStart(d.card) ? (
            <a key={d.id} className={`dial${tone}`} href={d.card.href}>
              {face}
              <span className="dial-cta">{d.card.cta}</span>
            </a>
          ) : (
            <button key={d.id} type="button" className={`dial${tone}`} aria-expanded={open === d.id} aria-controls={`dial-card-${d.id}`} onClick={() => setOpen(open === d.id ? null : d.id)}>
              {face}
              <span className="dial-cta">{open === d.id ? "Close" : "See detail"}</span>
            </button>
          );
        })}
      </div>
      {dials.map((d) =>
        isStart(d.card) ? null : (
          <section key={d.id} id={`dial-card-${d.id}`} className={`card dial-card${d.tone ? ` tone-${d.tone}` : ""}`} aria-label={d.name} hidden={open !== d.id}>
            {d.card}
          </section>
        ),
      )}
    </>
  );
}
