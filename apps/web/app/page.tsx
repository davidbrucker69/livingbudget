import { HeroCheckupPreview } from "./components/landing/hero-checkup-preview";
import { PricingSection } from "./components/landing/pricing-section";
import { VersionTimelinePreview } from "./components/landing/version-timeline-preview";

const RULES = [
  {
    num: "01",
    title: "Deterministic math, zero guesswork",
    body: "A rules engine compares your plan against actual spending. Same numbers, same proposal. AI never invents or changes a dollar amount.",
  },
  {
    num: "02",
    title: "Fixed bills stay untouchable",
    body: "Mark rent, loans, insurance, or savings transfers as locked. No proposal can touch them, and no category can drop below them.",
  },
  {
    num: "03",
    title: "You decide every single change",
    body: "Accept the proposed figure, type your own, or decline. Declines are remembered so you are not nagged unless spending moves further.",
  },
  {
    num: "04",
    title: "Dated versions, clean history",
    body: "Every accepted update stamps a new dated version. Past months stay measured against the budget in force then.",
  },
];

const FAQS = [
  {
    q: "Will Living Budget change my budget without asking me?",
    a: "Never. Living Budget only proposes changes with the exact math behind them. Nothing moves until you click Accept or save your own number.",
  },
  {
    q: "Does AI set or change the dollar amounts?",
    a: "No. Every amount comes from the deterministic rules engine or your own edit. Each proposal shows the rule and the math behind it in plain words.",
  },
  {
    q: "What happens to fixed bills like rent, trucks, or loans?",
    a: "Lock them. Locked commitments are never changed by a proposal, and Living Budget refuses any category drop that would undercut your locked bills.",
  },
  {
    q: "Can I see what my budget looked like six months ago?",
    a: "Yes. Every accepted change creates a new dated version (Version 1, Version 2, Version 3). Earlier versions stay saved, and past months are always compared against the version that was live then.",
  },
  {
    q: "How do I get my transactions in?",
    a: "Type them by hand, import CSV, Excel, OFX, QFX, or QIF files with up to 12 months of history, or link bank and card accounts on Personal and Business plans.",
  },
  {
    q: "For businesses, does a budget update mess up estimates I already sent?",
    a: "Estimates are coming soon and are not in Living Budget yet. When they arrive, sent estimates will stay tied to their original numbers, and new estimates can pull your updated rates when you are ready.",
  },
];

const JSON_LD = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": "https://livingbudget.com/#organization",
      name: "Living Budget",
      url: "https://livingbudget.com",
      logo: "https://livingbudget.com/icon.svg",
    },
    {
      "@type": "WebSite",
      "@id": "https://livingbudget.com/#website",
      name: "Living Budget",
      url: "https://livingbudget.com",
      publisher: { "@id": "https://livingbudget.com/#organization" },
    },
    {
      "@type": "SoftwareApplication",
      name: "Living Budget",
      publisher: { "@id": "https://livingbudget.com/#organization" },
      applicationCategory: "FinanceApplication",
      operatingSystem: "Web",
      url: "https://livingbudget.com",
      description:
        "Living Budget compares your plan against actual spending, proposes updates with the math, and waits for your approval. Patent pending.",
      offers: [
        { "@type": "Offer", name: "Free", price: "0.00", priceCurrency: "USD" },
        { "@type": "Offer", name: "Personal Monthly", price: "4.99", priceCurrency: "USD" },
        { "@type": "Offer", name: "Personal Yearly", price: "48.00", priceCurrency: "USD" },
        { "@type": "Offer", name: "Business Single Entity Monthly", price: "29.00", priceCurrency: "USD" },
        { "@type": "Offer", name: "Business Single Entity Yearly", price: "278.00", priceCurrency: "USD" },
        { "@type": "Offer", name: "Business Multi-Entity Monthly", price: "59.00", priceCurrency: "USD" },
        { "@type": "Offer", name: "Business Multi-Entity Yearly", price: "566.00", priceCurrency: "USD" },
      ],
    },
    {
      "@type": "FAQPage",
      mainEntity: FAQS.map((item) => ({
        "@type": "Question",
        name: item.q,
        acceptedAnswer: {
          "@type": "Answer",
          text: item.a,
        },
      })),
    },
  ],
};

export default function HomePage() {
  return (
    <div className="lp-root">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD) }}
      />

      <header className="lp-header">
        <div className="lp-header-inner">
          <a href="/" className="lp-wordmark">
            <img src="/icon.svg" alt="" width={30} height={30} className="lp-wordmark-icon" />
            <span>Living Budget</span>
            <span className="lp-wordmark-tag">Patent pending</span>
          </a>

          <nav className="lp-nav" aria-label="Primary">
            <a href="#how-it-works" className="lp-nav-link is-desktop">
              How it works
            </a>
            <a href="#pricing" className="lp-nav-link is-desktop">
              Pricing
            </a>
            <a href="#faq" className="lp-nav-link is-desktop">
              FAQ
            </a>
            <a href="/signin" className="lp-nav-link is-always">
              Sign in
            </a>
            <a href="/signup" className="lp-btn-ink is-header">
              Start free
            </a>
          </nav>
        </div>
      </header>

      <main>
        {/* ACT I: HERO */}
        <section className="ed-hero">
          <div className="ed-wrap ed-hero-grid">
            <div className="ed-hero-copy">
              <p className="ed-kicker">
                <span className="ed-kicker-sq" aria-hidden="true" />
                Personal &amp; Business Budgeting · Patent pending
              </p>

              <h1 className="ed-hero-title">
                <span className="ed-hero-line">
                  Watch <span className="ed-accent">your money.</span>
                </span>
                <span className="ed-hero-line">Easily track your budget.</span>
              </h1>

              <p className="ed-hero-sub">
                Most budgets break the first month real life shows up. Living Budget watches what
                you actually spend, proposes the update with the math, and waits for your call.
              </p>

              <div className="ed-hero-actions">
                <a href="/signup" className="lp-btn-ink is-lg">
                  Start free →
                </a>
                <a href="#how-it-works" className="ed-hero-link">
                  See how it works
                </a>
              </div>

              <p className="ed-hero-meta">
                Free forever tier ($0.00). Start with a CSV or manual entry. No bank login required.
              </p>
            </div>

            <div className="ed-hero-visual">
              <HeroCheckupPreview />
            </div>
          </div>
        </section>

        {/* ANSWER FIRST: WHAT IS LIVING BUDGET */}
        <section className="ed-section ed-answer" id="what-is-living-budget">
          <div className="ed-wrap">
            <div className="ed-section-head">
              <h2 className="ed-section-title">What is Living Budget?</h2>
            </div>
            <p className="ed-answer-lead">
              Living Budget is a budgeting app for households and small businesses that keeps your
              budget up to date as real life changes. It compares what you planned with what you
              actually spent, proposes an update with the math behind it, and changes nothing until
              you accept. Every accepted change is saved as a new version, so your history stays
              intact. The Free plan costs $0.00 forever; paid plans start at $4.99 a month.
            </p>
          </div>
        </section>

        {/* ACT II: WHY STATIC BUDGETS FAIL */}
        <section className="ed-manifesto" id="manifesto">
          <div className="ed-wrap">
            <p className="ed-section-index is-light">Why static budgets fail</p>

            <div className="ed-manifesto-grid">
              <div className="ed-manifesto-prose">
                <h2 className="ed-manifesto-title">
                  Static budgets are <span className="ed-lie">a lie.</span>
                </h2>
                <p>
                  Every January, people build a tidy spreadsheet. By March, groceries are up $130.00,
                  a truck needs tires, a client pays 30 days late, or you hire another hand. The
                  spreadsheet turns red, makes you feel behind, and gets abandoned.
                </p>
                <p>
                  A real budget expects life to move. Instead of scolding you or silently rewriting
                  your plan, Living Budget flags what actually drifted, shows the exact numbers
                  behind it, and lets you decide.
                </p>
                <p className="ed-manifesto-punch">
                  Your plan stays honest. Your history stays intact. You stay in charge.
                </p>
              </div>

              <div className="ed-rules-list">
                {RULES.map((rule) => (
                  <article key={rule.num} className="ed-rule-item">
                    <span className="ed-rule-num">{rule.num}</span>
                    <div>
                      <h3>{rule.title}</h3>
                      <p>{rule.body}</p>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* ACT III: HOW IT WORKS + INTERACTIVE VERSION LEDGER */}
        <section className="ed-section" id="how-it-works">
          <div className="ed-wrap">
            <div className="ed-section-head">
              <p className="ed-section-index">How a living budget works in 3 steps</p>
              <h2 className="ed-section-title">Three steps. One honest paper trail.</h2>
            </div>

            <div className="ed-steps-grid">
              <article className="ed-step">
                <span className="ed-step-num">Step 1</span>
                <h3>Bring your numbers</h3>
                <p>
                  Enter transactions by hand, upload CSV, Excel, OFX, QFX, or QIF files (up to 12
                  months), or connect bank accounts on paid plans.
                </p>
              </article>
              <article className="ed-step">
                <span className="ed-step-num">Step 2</span>
                <h3>Review what drifted</h3>
                <p>
                  Our rules engine checks actuals against your plan and surfaces only the categories
                  that crossed your threshold, with the exact math attached.
                </p>
              </article>
              <article className="ed-step">
                <span className="ed-step-num">Step 3</span>
                <h3>Stamp the new version</h3>
                <p>
                  Click Accept, type your own figure, or Decline. Accepted updates become Version 2,
                  Version 3, and beyond so you never lose what your budget looked like before.
                </p>
              </article>
            </div>

            <VersionTimelinePreview />
          </div>
        </section>

        {/* ACT IV: SIMPLE PRICING */}
        <section className="ed-section is-tinted" id="pricing">
          <div className="ed-wrap">
            <div className="ed-section-head">
              <p className="ed-section-index">Simple pricing</p>
              <h2 className="ed-section-title">Simple numbers. No gotchas.</h2>
            </div>

            <PricingSection />
          </div>
        </section>

        {/* ACT V: COMMON QUESTIONS */}
        <section className="ed-section" id="faq">
          <div className="ed-wrap ed-faq-grid">
            <div className="ed-faq-intro">
              <p className="ed-section-index">Common questions</p>
              <h2 className="ed-section-title">Questions people actually ask.</h2>
              <p className="ed-faq-sub">
                Plain answers about how proposals work, what stays locked, and how your numbers are
                handled.
              </p>
            </div>

            <div className="ed-faq-list">
              {FAQS.map((item) => (
                <details key={item.q} className="ed-faq-item">
                  <summary>{item.q}</summary>
                  <p>{item.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* FINAL CLOSE */}
        <section className="ed-close">
          <div className="ed-wrap ed-close-inner">
            <div>
              <h2 className="ed-close-title">Stop fighting a spreadsheet from January.</h2>
              <p className="ed-close-sub">
                Start free in two minutes. Bring a CSV or enter your numbers by hand.
              </p>
            </div>
            <div className="ed-close-actions">
              <a href="/signup" className="lp-btn-cream is-lg">
                Start free →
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
            <a href="#how-it-works">How it works</a>
            <a href="#pricing">Pricing</a>
            <a href="#faq">FAQ</a>
            <a href="/signin">Sign in</a>
            <a href="/signup">Start free</a>
            <a href="/privacy">Privacy</a>
            <a href="/terms">Terms</a>
          </nav>
          <p className="ed-footer-legal">Patent pending.</p>
        </div>
      </footer>
    </div>
  );
}
