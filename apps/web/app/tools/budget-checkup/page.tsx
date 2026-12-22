import type { Metadata } from "next";
import { LanguageSwitcher } from "@/app/components/language-switcher";
import { TRIAL_CTA, TRIAL_PERIOD_DAYS } from "@/lib/offer";
import { BudgetCheckupCalculator } from "./calculator";

const URL_ = "https://livingbudget.com/tools/budget-checkup";
const TITLE = "Free Budget Checkup and Drift Calculator";
const DESCRIPTION =
  "See where your budget drifted this month. Enter income, locked bills, and planned versus actual flexible spending to get your monthly drift, remaining margin, and a proposed next budget. Free, in your browser.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: URL_ },
  openGraph: { title: TITLE, description: DESCRIPTION, url: URL_, siteName: "Living Budget", type: "website" },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
};

const FAQS = [
  {
    q: "What is budget drift?",
    a: "Budget drift is the gap between what you planned to spend and what you actually spent. This checkup adds up that gap across your flexible categories and marks any category that moved more than 5% away from plan, so you can see what changed before next month.",
  },
  {
    q: "What does locked mean?",
    a: "Locked bills are fixed costs like rent, insurance, or a loan payment. They stay at their exact amount in the proposed next budget. Only flexible categories that drifted are adjusted, which is the core idea behind the patent pending Living Budget.",
  },
  {
    q: "Is my information private?",
    a: "The calculator runs in your browser, and you can see every result without entering an email. If you ask us to email your report, we keep your email and the totals from your checkup so we can send it. We never ask for bank logins or card numbers in this tool.",
  },
];

const jsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebApplication",
      "@id": URL_ + "#app",
      name: "Living Budget Checkup and Drift Calculator",
      description: DESCRIPTION,
      url: URL_,
      applicationCategory: "FinanceApplication",
      operatingSystem: "Any (web browser)",
      browserRequirements: "Requires JavaScript",
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
      publisher: { "@type": "Organization", name: "Living Budget", url: "https://livingbudget.com" },
    },
    {
      "@type": "FAQPage",
      "@id": URL_ + "#faq",
      mainEntity: FAQS.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
    },
  ],
};

export default function BudgetCheckupPage() {
  return (
    <div className="lp-root about-root">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />

      <header className="lp-header">
        <div className="lp-header-inner">
          <a href="/" className="lp-wordmark">
            <img src="/icon.svg" alt="" width={30} height={30} className="lp-wordmark-icon" />
            <span>Living Budget</span>
            <span className="lp-wordmark-tag">Patent pending</span>
          </a>
          <nav className="lp-nav" aria-label="Primary">
            <a href="/personal" className="lp-nav-link is-desktop">
              Personal
            </a>
            <a href="/business" className="lp-nav-link is-desktop">
              Business
            </a>
            <a href="/about" className="lp-nav-link is-desktop">
              About
            </a>
            <a href="/signin" className="lp-nav-link is-always">
              Sign in
            </a>
            <a href="/signup" className="lp-btn-ink is-header">
              <span className="lp-cta-full">{TRIAL_CTA}</span>
              <span className="lp-cta-short">Start trial</span>
            </a>
          </nav>
        </div>
      </header>

      <main>
        <section className="ed-section about-hero bc-hero">
          <div className="ed-wrap about-hero-inner">
            <p className="ed-section-index">
              <a href="/tools">Free tools</a> / Budget Checkup
            </p>
            <h1 className="about-title">Budget Checkup and Drift Calculator</h1>
            <p className="about-lead">
              See where your budget drifted this month and what next month could look like. Your locked bills stay
              locked. Free in your browser, with nothing to download or install.
            </p>
          </div>
        </section>

        <section className="ed-section bc-section" aria-label="Budget Checkup calculator">
          <div className="ed-wrap">
            <BudgetCheckupCalculator />
          </div>
        </section>

        <section className="ed-section" aria-labelledby="bc-faq-title">
          <div className="ed-wrap">
            <div className="ed-section-head">
              <p className="ed-section-index">Questions</p>
              <h2 className="ed-section-title" id="bc-faq-title">
                About this checkup
              </h2>
            </div>
            <div className="about-grid">
              {FAQS.map((f) => (
                <article className="about-card" key={f.q}>
                  <h3>{f.q}</h3>
                  <p>{f.a}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="ed-close">
          <div className="ed-wrap ed-close-inner">
            <div>
              <h2 className="ed-close-title">Want this checkup every month, automatically?</h2>
              <p className="ed-close-sub">
                Living Budget reads your real transactions, proposes the update with the exact math, and waits for
                your OK. Start a {TRIAL_PERIOD_DAYS}-day free trial. A card is required. Cancel anytime.
              </p>
            </div>
            <div className="ed-close-actions">
              <a href="/signup" className="lp-btn-cream is-lg">
                Start your 30-day free trial
              </a>
              <a href="/signin" className="ed-close-signin">
                Sign in
              </a>
            </div>
          </div>
        </section>
      </main>

      <footer className="ed-footer">
        <div className="ed-wrap ed-footer-inner">
          <div className="ed-footer-brand">
            <strong>Living Budget</strong>
            <span>Watch your money. Easily track your budget.</span>
          </div>
          <nav className="ed-footer-links" aria-label="Footer">
            <a href="/">Home</a>
            <a href="/personal">Personal</a>
            <a href="/business">Business</a>
            <a href="/about">About</a>
            <a href="/tools">Free tools</a>
            <a href="/answers">Answers</a>
            <a href="/mcp">AI Connector (MCP)</a>
            <a href="/signin">Sign in</a>
            <a href="/signup">{TRIAL_CTA}</a>
            <a href="/privacy">Privacy</a>
            <a href="/terms">Terms</a>
          </nav>
          <LanguageSwitcher page="home" current="en" />
          <p className="ed-footer-legal">Patent pending.</p>
        </div>
      </footer>
    </div>
  );
}
