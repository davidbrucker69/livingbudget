"use client";

/** The last resort, when even the page frame breaks. It brings its own page and plain styles. */
export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", maxWidth: 560, margin: "0 auto", padding: 24, lineHeight: 1.5 }}>
        <title>Something went wrong | Living Budget</title>
        <h1>Something went wrong</h1>
        <p>Living Budget did not load. Try again, or write to support@livingbudget.com if it keeps happening.</p>
        <button type="button" onClick={reset} style={{ font: "inherit", padding: "10px 16px" }}>
          Try again
        </button>
      </body>
    </html>
  );
}
