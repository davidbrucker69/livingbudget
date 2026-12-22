import type { Metadata } from "next";
import { languageAlternates } from "@/lib/i18n";
import { LandingPage } from "../components/landing/landing-page";

export const metadata: Metadata = {
  title: "Living Budget Business: operating budgets that update with your OK",
  description:
    "Living Budget Business is a web app for operating companies. Keep shop overhead locked, review crew fuel and materials, and save dated versions. $29.00/mo or $59.00/mo. Nothing to download. Patent pending.",
  alternates: languageAlternates("en", "business"),
};

export default function BusinessPage() {
  return <LandingPage audience="business" path="/business" />;
}
