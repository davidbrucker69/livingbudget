"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { SignOutButton } from "./sign-out";
import { HeaderLogo, FooterLogo } from "./brand-logo";
import { SubmitGuard } from "./submit-guard";

const SELF_FRAMED = new Set(["/", "/personal", "/business", "/signup", "/signin", "/forgot", "/reset", "/privacy", "/terms", "/help", "/about", "/mcp", "/wordpress", "/tools", "/tools/budget-checkup", "/new-year", "/news", "/news/confirm", "/invite", "/signin/code", "/verify", "/unsubscribe"]);

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  // The landing page and the account pages bring their own header and footer.
  const path = pathname.replace(/\/+$/, "") || "/";
  // Video share pages (/watch/<slug>) bring their own marketing header and footer.
  // Answer hub pages (/answers and /answers/<slug>) bring their own marketing header and footer.
  if (SELF_FRAMED.has(path) || path === "/watch" || path.startsWith("/watch/") || path === "/answers" || path.startsWith("/answers/") ||
    // The guides (/guides and /guides/<slug>) use the same frame as the legal pages.
    path === "/guides" || path.startsWith("/guides/") ||
    // Localized pages (/es, /fr, /de, /pt and their personal, business, and answers pages).
    /^\/(es|fr|de|pt)(\/(personal|business|answers))?$/.test(path)) {
    return <>{children}</>;
  }
  return (
    <>
      <header className="top">
        <a className="brand" href="/">
          <HeaderLogo />
        </a>
        <nav>
          <a href="/app">My budgets</a> <a href="/account">My account</a> <a href="/help">Help</a>
        </nav>
        {path === "/offline" ? null : <SignOutButton />}
      </header>
      <main id="main" tabIndex={-1}>{children}</main>
      <footer>
        <FooterLogo />
        <nav className="footer-links" aria-label="Footer">
          <a href="/help">Help</a>
          <a href="/privacy">Privacy</a>
          <a href="/terms">Terms</a>
          <a href="mailto:support@livingbudget.com">support@livingbudget.com</a>
        </nav>
        Living Budget. Patent pending.
      </footer>
      <SubmitGuard />
    </>
  );
}
