"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  if (pathname === "/") {
    return <>{children}</>;
  }
  return (
    <>
      <header className="top">
        <a className="brand" href="/">
          Living Budget
        </a>
        <nav>
          <a href="/app">My budgets</a>
        </nav>
      </header>
      <main>{children}</main>
      <footer>Living Budget. Patent pending.</footer>
    </>
  );
}
