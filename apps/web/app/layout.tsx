import type { Metadata, Viewport } from "next";
import { Nunito } from "next/font/google";
import { AppShell } from "./components/app-shell";
import { ServiceWorker } from "./components/pwa";
import "./globals.css";
import "./landing.css";

const nunito = Nunito({
  subsets: ["latin"],
  weight: ["500", "600", "700", "800", "900"],
  variable: "--font-sans",
  display: "swap",
});

const TITLE = "Living Budget: A budget that updates itself, with your OK.";
const DESCRIPTION =
  "Living Budget compares your plan against actual spending, proposes the update with the math, and waits for your call. Patent pending.";

export const metadata: Metadata = {
  metadataBase: new URL("https://livingbudget.com"),
  title: TITLE,
  description: DESCRIPTION,
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Budget", statusBarStyle: "default" },
  alternates: {
    canonical: "/",
  },
  icons: {
    icon: [
      { url: "/icon.svg", type: "image/svg+xml" },
      { url: "/icon", type: "image/png" },
    ],
    shortcut: "/icon.svg",
    apple: [{ url: "/apple-icon", sizes: "180x180", type: "image/png" }],
  },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: "https://livingbudget.com/",
    siteName: "Living Budget",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: TITLE,
    description: DESCRIPTION,
  },
};

export const viewport: Viewport = {
  themeColor: "#ffd3bd",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={nunito.variable}>
      <body>
        <a className="skip-link" href="#main">Skip to main content</a>
        <AppShell>{children}</AppShell>
        <ServiceWorker />
      </body>
    </html>
  );
}
