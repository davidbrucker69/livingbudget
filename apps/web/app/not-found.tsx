import type { Metadata } from "next";

export const metadata: Metadata = { title: "Page not found | Living Budget", robots: { index: false } };

export default function NotFound() {
  return (
    <div className="error-page">
      <h1>We can&apos;t find that page</h1>
      <p>The address may have a typo, or the page may have moved. Your budget is not affected.</p>
      <nav className="link-list" aria-label="Where to go next">
        <a href="/">Home</a>
        <a href="/app">My budgets</a>
        <a href="/help">Help</a>
      </nav>
    </div>
  );
}
