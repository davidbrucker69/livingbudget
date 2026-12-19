import type { ReactNode } from "react";

// Shared frame for the public legal pages (/privacy, /terms).
// Same warm-paper, stark-ink, money-green header and footer as the landing page.
export function LegalShell({ children }: { children: ReactNode }) {
  return (
    <div className="lp-root auth-root">
      <header className="lp-header">
        <div className="lp-header-inner">
          <a href="/" className="lp-wordmark">
            <img src="/icon.svg" alt="" width={30} height={30} className="lp-wordmark-icon" />
            <span>Living Budget</span>
            <span className="lp-wordmark-tag">Patent pending</span>
          </a>
          <nav className="lp-nav" aria-label="Primary">
            <a href="/#pricing" className="lp-nav-link is-desktop">
              Pricing
            </a>
            <a href="/signin" className="lp-nav-link is-always">
              Sign in
            </a>
            <a href="/signup" className="lp-btn-ink is-header">
              Start 30-day free trial
            </a>
          </nav>
        </div>
      </header>
      <main className="legal-main">
        <article className="legal-doc">{children}</article>
      </main>
      <footer className="ed-footer legal-footer">
        <div className="ed-wrap ed-footer-inner">
          <div className="ed-footer-brand">
            <strong>Living Budget</strong>
            <span>Watch your money. Easily track your budget.</span>
          </div>
          <nav className="ed-footer-links" aria-label="Footer">
            <a href="/">Home</a>
            <a href="/about">About</a>
            <a href="/privacy">Privacy</a>
            <a href="/terms">Terms</a>
            <a href="/signin">Sign in</a>
            <a href="/signup">Start 30-day free trial</a>
          </nav>
          <p className="ed-footer-legal">Patent pending.</p>
        </div>
      </footer>
    </div>
  );
}
