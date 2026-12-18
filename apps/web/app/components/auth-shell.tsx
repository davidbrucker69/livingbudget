import type { ReactNode } from "react";

// Shared frame for the signed-out account pages (/signup, /signin, /forgot, /reset).
// It uses the same header, logo, fonts, and colors as the landing page.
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
            <img src="/icon.svg" alt="" width={32} height={32} className="lp-wordmark-icon" />
            <span>Living Budget</span>
          </a>
          <nav className="lp-nav" aria-label="Account">
            {onSignIn ? (
              <a href="/signup" className="lp-btn-primary is-header">
                Start free
              </a>
            ) : (
              <a href="/signin" className="lp-nav-signin is-always">
                Sign in
              </a>
            )}
          </nav>
        </div>
      </header>
      <main className="auth-main">
        <div className="auth-card">{children}</div>
        <p className="auth-back">
          <a href="/">Back to the Living Budget home page</a>
        </p>
      </main>
      <footer className="auth-footer">Living Budget. Patent pending.</footer>
    </div>
  );
}
