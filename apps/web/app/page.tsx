import type { Metadata } from "next";
import { languageAlternates } from "@/lib/i18n";
import { LandingPage } from "./components/landing/landing-page";

export const metadata: Metadata = {
  title: "Living Budget: A budget that updates itself, with your OK.",
  description:
    "Living Budget is a web app for household and business budgets. It proposes updates with the math and waits for your OK. Nothing to download. Patent pending.",
  alternates: languageAlternates("en", "home"),
};

export default function HomePage() {
  return <LandingPage audience="personal" path="/" />;
}
