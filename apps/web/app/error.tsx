"use client";

import { useEffect } from "react";

/** Shown when a page breaks. The error's own words stay in the server log; the code finds them. */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => console.error(error), [error]);
  return (
    <div className="error-page">
      <h1>Something went wrong</h1>
      <p>This page did not load. Try again. If it keeps happening, tell us and we will look into it.</p>
      <p>
        <button type="button" onClick={reset}>
          Try again
        </button>
      </p>
      <nav className="link-list" aria-label="Where to go next">
        <a href="/">Home</a>
        <a href="/app">My budgets</a>
        <a href="/help">Help</a>
      </nav>
      {error.digest ? <p className="muted">If you write to us, include this code: {error.digest}</p> : null}
    </div>
  );
}
