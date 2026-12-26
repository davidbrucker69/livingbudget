import type { ReactNode } from "react";

// Shared frame for the signed-out account pages (/signup, /signin, /forgot, /reset).
// Matches the warm-paper and stark-ink editorial aesthetic of the landing page.
export function AuthShell({
  page,
  children,
}: {
  page: "signup" | "signin" | "forgot" | "reset";
  children: ReactNode;
}) {
  const onSignIn = page === "signin" || page === "forgot" || page === "reset";
  return (
    <div className="lp-root auth-root">
      <header className="lp-header">
        <div className="lp-header-inner">
          <a href="/" className="lp-wordmark">
            <img src="/icon.svg" alt="" width={30} height={30} className="lp-wordmark-icon" />
            <span>Living Budget</span>
          </a>
          <nav className="lp-nav" aria-label="Account">
            {onSignIn ? (
              <a href="/signup" className="lp-btn-ink is-header">
                Start free
              </a>
            ) : (
              <a href="/signin" className="lp-nav-link is-always">
                Sign in
              </a>
            )}
          </nav>
        </div>
      </header>
      <main id="main" tabIndex={-1} className="auth-main">
        <div className="auth-card">{children}</div>
        <p className="auth-back">
          <a href="/">Back to livingbudget.com</a>
        </p>
      </main>
      <footer className="auth-footer">
        <span>Living Budget. Patent pending.</span>
        <nav className="auth-footer-links" aria-label="Legal">
          <a href="/about">About</a>
          <a href="/help">Help</a>
          <a href="/privacy">Privacy</a>
          <a href="/terms">Terms</a>
        </nav>
      </footer>
    </div>
  );
}
