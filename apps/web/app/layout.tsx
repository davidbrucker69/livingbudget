import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Living Budget",
  description: "A budget that keeps itself current. Patent pending.",
  manifest: "/manifest.webmanifest",
};

export const viewport: Viewport = { themeColor: "#1f6f5c", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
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
      </body>
    </html>
  );
}
