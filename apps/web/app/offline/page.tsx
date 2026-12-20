import type { Metadata } from "next";

export const metadata: Metadata = { title: "Offline | Living Budget", robots: { index: false } };
export const dynamic = "force-static";

// Shown by the service worker when a page cannot load. Budget pages are never stored on the
// device (default chosen here: financial data stays off shared phones), so this is all
// that works without a connection.
export default function Offline() {
  return (
    <>
      <h1>You are offline</h1>
      <p>Living Budget needs a connection to show your latest numbers. Nothing you have saved is lost.</p>
      <p>
        <a href="/app">Try again</a>
      </p>
    </>
  );
}
