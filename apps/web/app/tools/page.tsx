import type { Metadata } from "next";
import { LanguageSwitcher } from "@/app/components/language-switcher";
import { TRIAL_CTA, TRIAL_PERIOD_DAYS } from "@/lib/offer";

const TITLE = "Free Budget Tools: Budget Checkup and Drift Calculator";
const DESCRIPTION =
  "Free browser tools from Living Budget. Run a Budget Checkup to see where your household or business budget drifted this month, with no download and no account.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "https://livingbudget.com/tools" },
  openGraph: { title: TITLE, description: DESCRIPTION, url: "https://livingbudget.com/tools", siteName: "Living Budget", type: "website" },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
};

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "CollectionPage",
  name: TITLE,
  description: DESCRIPTION,
  url: "https://livingbudget.com/tools",
  isPartOf: { "@type": "WebSite", name: "Living Budget", url: "https://livingbudget.com" },
};

export default function ToolsPage() {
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
        <section className="ed-section about-hero">
          <div className="ed-wrap about-hero-inner">
            <p className="ed-section-index">Free tools</p>
            <h1 className="about-title">Free budget tools that run right in your browser.</h1>
            <p className="about-lead">
              Try the ideas behind Living Budget before you sign up. Nothing to download or install, and no account
              needed to see your results.
            </p>
          </div>
        </section>

        <section className="ed-section" aria-labelledby="tools-list-title">
          <div className="ed-wrap">
            <h2 className="ed-section-title" id="tools-list-title">
              Pick a tool
            </h2>
            <div className="about-grid" style={{ marginTop: 24 }}>
              <article className="about-card">
                <p className="ed-section-index">Free calculator</p>
                <h3>Budget Checkup and Drift Calculator</h3>
                <p>
                  Enter your monthly income, your locked bills, and what you planned versus actually spent in each
                  flexible category. See your monthly drift, your remaining margin, and a proposed next budget that
                  keeps every locked bill exactly where it is.
                </p>
                <p>
                  <a className="lp-btn-ink is-lg" href="/tools/budget-checkup">
                    Open the Budget Checkup
                  </a>
                </p>
              </article>
              <article className="about-card">
                <p className="ed-section-index">AI connector</p>
                <h3>Living Budget for Claude, ChatGPT, and Grok Bot</h3>
                <p>
                  Already use an AI assistant? Connect your Living Budget workspace over MCP and ask what changed,
                  check bills and savings goals, or run a checkup.
                </p>
                <p>
                  <a className="about-link" href="/mcp">
                    See the AI connector setup
                  </a>
                </p>
              </article>
              <article className="about-card">
                <p className="ed-section-index">{TRIAL_PERIOD_DAYS}-day free trial</p>
                <h3>Let Living Budget do the checkup every month</h3>
                <p>
                  Living Budget compares your plan with your real transactions, proposes the update with the exact
                  math behind it, and waits for your OK. A card is required to start the trial. Cancel anytime.
                </p>
                <p>
                  <a className="lp-btn-ink is-lg" href="/signup">
                    {TRIAL_CTA}
                  </a>
                </p>
              </article>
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
            <a href="/tools" aria-current="page">Free tools</a>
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
