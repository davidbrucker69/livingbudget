import type { Metadata, Viewport } from "next";
import { Inter, Poppins } from "next/font/google";
import { AppShell } from "./components/app-shell";
import "./globals.css";
import "./landing.css";

const poppins = Poppins({
  subsets: ["latin"],
  weight: ["600", "700"],
  variable: "--font-poppins",
  display: "swap",
});

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "600", "700"],
  variable: "--font-inter",
  display: "swap",
});

const TITLE = "Living Budget: Watch Your Money. Easily Track Your Budget.";
const DESCRIPTION =
  "Living Budget compares your plan with what actually happened and proposes changes, each with the reason. You decide every one. Start free.";

export const metadata: Metadata = {
  metadataBase: new URL("https://livingbudget.com"),
  title: TITLE,
  description: DESCRIPTION,
  manifest: "/manifest.webmanifest",
  alternates: {
    canonical: "/",
  },
  icons: {
    icon: [
      { url: "/icon.svg", type: "image/svg+xml" },
      { url: "/icon", type: "image/png" },
    ],
    shortcut: "/icon.svg",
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
  themeColor: "#0F3D33",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${poppins.variable} ${inter.variable}`}>
      <body>
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
