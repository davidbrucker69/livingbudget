import type { Metadata } from "next";
import { languageAlternates } from "@/lib/i18n";
import { LandingPage } from "../components/landing/landing-page";

export const metadata: Metadata = {
  title: "Living Budget Personal: household budgets that update with your OK",
  description:
    "Living Budget Personal is a web app for household budgets. Review a Groceries checkup, keep rent locked, and save dated versions. $4.99/mo or $48.00/yr. Nothing to download. Patent pending.",
  alternates: languageAlternates("en", "personal"),
};

export default function PersonalPage() {
  return <LandingPage audience="personal" path="/personal" />;
}
