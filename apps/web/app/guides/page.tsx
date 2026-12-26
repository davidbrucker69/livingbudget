import type { Metadata } from "next";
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
      <h1>Money guides</h1>
      <p className="legal-updated">Free. United States only. Facts last checked {GUIDES_CHECKED_TEXT}.</p>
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
      <p>
        These are general guides, for education only. They are not legal, tax or credit advice, and they aren&apos;t advice for your own situation. Living Budget does not contact creditors, negotiate for you or handle debt
        payments.
      </p>
    </LegalShell>
  );
}
