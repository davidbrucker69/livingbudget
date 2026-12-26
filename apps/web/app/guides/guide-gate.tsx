"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

const KEY = "lb-guides-understood";

// Runs before the page is painted, so someone who already said "I understand" never sees the step again.
const REMEMBER = `try{if(localStorage.getItem("${KEY}")==="1")document.currentScript.parentElement.dataset.understood="true"}catch(e){}`;

/**
 * Asks for "I understand" before a guide, or the list of guides, shows. The choice stays in this
 * browser and is never sent to us. The guide is in the page from the start, only not displayed, so
 * search engines can still read it; not displayed also keeps it from the keyboard and screen readers.
 */
export function GuideGate({ children }: { children: ReactNode }) {
  const [understood, setUnderstood] = useState(false);
  const content = useRef<HTMLDivElement>(null);
  const clicked = useRef(false);

  useEffect(() => {
    try {
      if (localStorage.getItem(KEY) === "1") setUnderstood(true);
    } catch {
      // Storage is blocked: the step shows on each page instead.
    }
  }, []);

  useEffect(() => {
    if (!understood || !clicked.current) return;
    // The button is gone, so the keyboard and screen reader move to the guide's title.
    const title = content.current?.querySelector("h1");
    title?.setAttribute("tabindex", "-1");
    title?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [understood]);

  function agree() {
    try {
      localStorage.setItem(KEY, "1");
    } catch {
      // Still shows this page.
    }
    clicked.current = true;
    setUnderstood(true);
  }

  return (
    <div className="guide-gate" data-understood={understood} suppressHydrationWarning>
      <script dangerouslySetInnerHTML={{ __html: REMEMBER }} />
      <noscript>
        {/* Without scripts the button can't work, so the guide shows with its own notice. */}
        <style>{".guide-gate > .guide-gate-ask { display: none; } .guide-gate > .guide-gate-content { display: block; }"}</style>
      </noscript>
      <section className="guide-gate-ask" aria-labelledby="guide-gate-title">
        <h1 id="guide-gate-title">Before you read</h1>
        <div className="guide-notice">
          <strong>Our money guides are not legal advice.</strong> They are general guides, for education only. They are not tax or credit advice either, and they aren&apos;t advice for your own situation. Living Budget does not contact
          creditors, negotiate for you or handle debt payments.
        </div>
        <button type="button" className="lp-btn-ink" onClick={agree}>
          I understand
        </button>
        <p>
          <a href="/">Back to the home page</a>
        </p>
      </section>
      <div className="guide-gate-content" ref={content}>
        {children}
      </div>
    </div>
  );
}
