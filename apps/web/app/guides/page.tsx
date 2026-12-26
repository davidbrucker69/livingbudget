import type { Metadata } from "next";
import { GuideGate } from "@/app/guides/guide-gate";
import { LegalShell } from "@/app/components/legal-shell";
import { GUIDES, GUIDES_CHECKED_TEXT } from "@/lib/guides";

const TITLE = "Free money guides | Living Budget";
const DESCRIPTION = "Free general guides, for education only, on talking to card companies, debt collectors, the IRS, and customers who owe you.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "https://livingbudget.com/guides" },
  openGraph: { title: TITLE, description: DESCRIPTION, url: "https://livingbudget.com/guides", siteName: "Living Budget", type: "website" },
};

export default function GuidesPage() {
  return (
    <LegalShell>
      <GuideGate>
        <h1>Money guides</h1>
        <p className="legal-updated">Free. United States only. Facts last checked {GUIDES_CHECKED_TEXT}.</p>
        <aside className="guide-notice" aria-label="Not legal advice">
          <strong>These guides are not legal advice.</strong> They are general guides, for education only. They are not tax or credit advice either, and they aren&apos;t advice for your own situation. Living Budget does not contact creditors,
          negotiate for you or handle debt payments.
        </aside>
        <p className="legal-lead">Realistic goals, not financial prison. These guides explain how things generally work, so you can make your own calls.</p>
        <ul className="guide-list">
          {GUIDES.map((g) => (
            <li key={g.slug}>
              <a href={`/guides/${g.slug}`}>{g.title}</a>
              <span>
                {g.who}. {g.description}
              </span>
            </li>
          ))}
        </ul>
      </GuideGate>
    </LegalShell>
  );
}
