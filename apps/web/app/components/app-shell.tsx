"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

const SELF_FRAMED = new Set(["/", "/personal", "/business", "/signup", "/signin", "/forgot", "/reset", "/privacy", "/terms", "/about", "/mcp", "/tools", "/tools/budget-checkup", "/invite", "/signin/code", "/verify", "/unsubscribe"]);

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  // The landing page and the account pages bring their own header and footer.
  const path = pathname.replace(/\/+$/, "") || "/";
  // Video share pages (/watch/<slug>) bring their own marketing header and footer.
  // Answer hub pages (/answers and /answers/<slug>) bring their own marketing header and footer.
  if (SELF_FRAMED.has(path) || path === "/watch" || path.startsWith("/watch/") || path === "/answers" || path.startsWith("/answers/")) {
    return <>{children}</>;
  }
  return (
    <>
      <header className="top">
        <a className="brand" href="/">
          Living Budget
        </a>
        <nav>
          <a href="/app">My budgets</a> <a href="/account">My account</a>
        </nav>
      </header>
      <main>{children}</main>
      <footer>Living Budget. Patent pending.</footer>
    </>
  );
}
