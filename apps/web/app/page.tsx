import { HeroCheckupPreview } from "./components/landing/hero-checkup-preview";
import { PricingSection } from "./components/landing/pricing-section";
import { StickyMobileCta } from "./components/landing/sticky-mobile-cta";
import { VersionTimelinePreview } from "./components/landing/version-timeline-preview";
import { VideoSlots } from "./components/landing/video-slots";
import { TRIAL_CARD_NOTE, TRIAL_CTA, TRIAL_PERIOD_DAYS } from "@/lib/offer";

const FAQS = [
  {
    q: "Will Living Budget change my budget without asking me?",
    a: "Never. Living Budget only proposes changes with the exact math behind them. Nothing moves until you click Accept or save your own number.",
  },
  {
    q: "Does AI set or change the dollar amounts?",
    a: "No. The same numbers always give the same proposal. Each proposal shows the math behind it in plain words, or you can type your own amount.",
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
    q: "How does the 30-day trial work?",
    a: `Every paid plan starts with ${TRIAL_PERIOD_DAYS} days free. Checkout saves a card up front. After ${TRIAL_PERIOD_DAYS} days the plan renews at the monthly or yearly price you picked unless you cancel. Cancel anytime from Plan and billing.`,
  },
  {
    q: "Do I need to download or install anything?",
    a: "No. Living Budget is a web app. It runs in any phone or computer browser at livingbudget.com, with nothing to download or install. The optional WordPress and WooCommerce plugin is separate, and only for WordPress sites.",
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
              {TRIAL_CTA}
            </a>
          </nav>
        </div>
      </header>

      <main>
        <section className="ed-hero">
          <div className="ed-wrap ed-hero-grid">
            <div className="ed-hero-copy">
              <p className="ed-kicker">
                <span className="ed-kicker-sq" aria-hidden="true" />
                Personal &amp; Business Budgeting · Patent pending
              </p>

              <h1 className="ed-hero-title">
                <span className="ed-hero-line">
                  A budget that <span className="ed-accent">updates itself,</span>
                </span>
                <span className="ed-hero-line">with your OK.</span>
              </h1>

              <p className="ed-hero-sub">
                Living Budget watches what you actually spend, proposes the update with the math,
                and waits for your call.
              </p>
              <p className="ed-hero-webapp">
                Living Budget is a web app. Open livingbudget.com in any phone or computer browser.
                Nothing to download or install.
              </p>

              <div className="ed-hero-actions">
                <a href="/signup" className="lp-btn-ink is-lg">
                  {TRIAL_CTA}
                </a>
                <a href="#how-it-works" className="ed-hero-link">
                  See how it works
                </a>
              </div>

              <p className="ed-hero-meta">
                <span className="ed-hero-meta-full">{TRIAL_CARD_NOTE}</span>
                <span className="ed-hero-meta-short">Card required. No charge today. Cancel anytime.</span>
              </p>
            </div>

            <div className="ed-hero-visual">
              <HeroCheckupPreview />
            </div>
          </div>
        </section>

        <VideoSlots />

        <section className="ed-section ed-answer" id="what-is-living-budget">
          <div className="ed-wrap">
            <div className="ed-section-head">
              <p className="ed-section-index">What is Living Budget?</p>
              <h2 className="ed-section-title">A living budget for real months.</h2>
            </div>
            <p className="ed-answer-lead">
              Living Budget is a web app for households and small businesses. It runs in any phone
              or computer browser at livingbudget.com, with nothing to download or install. The
              optional WordPress and WooCommerce plugin is separate, for WordPress sites. Living
              Budget compares what you planned with what you actually spent, proposes an update
              with the math, and changes nothing until you accept. Fixed bills stay locked. Every
              accepted change is saved as a dated version. Paid plans start with a {TRIAL_PERIOD_DAYS}-day
              free trial.
            </p>
          </div>
        </section>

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
                  Enter transactions by hand, upload a bank file, or connect accounts on paid plans.
                </p>
              </article>
              <article className="ed-step">
                <span className="ed-step-num">Step 2</span>
                <h3>Review what drifted</h3>
                <p>
                  The checkup compares actuals against your plan and surfaces only the categories
                  that crossed your threshold, with the exact math attached.
                </p>
              </article>
              <article className="ed-step">
                <span className="ed-step-num">Step 3</span>
                <h3>Stamp the new version</h3>
                <p>
                  Click Accept, type your own figure, or Decline. Accepted updates become a new dated version.
                </p>
              </article>
            </div>

            <VersionTimelinePreview />

            <div className="ed-mid-cta">
              <div>
                <h3>Ready to try it on your own numbers?</h3>
                <p>{TRIAL_CARD_NOTE}</p>
              </div>
              <a href="/signup" className="lp-btn-ink is-lg">
                {TRIAL_CTA}
              </a>
            </div>
          </div>
        </section>

        <section className="ed-section is-tinted" id="pricing">
          <div className="ed-wrap">
            <div className="ed-section-head">
              <p className="ed-section-index">Simple pricing</p>
              <h2 className="ed-section-title">Simple numbers. No gotchas.</h2>
            </div>

            <PricingSection />
          </div>
        </section>

        <section className="ed-section" id="faq">
          <div className="ed-wrap ed-faq-grid">
            <div className="ed-faq-intro">
              <p className="ed-section-index">Common questions</p>
              <h2 className="ed-section-title">Questions people actually ask.</h2>
              <p className="ed-faq-sub">
                Plain answers about how proposals work, what stays locked, and how the trial bills.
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

        <section className="ed-close">
          <div className="ed-wrap ed-close-inner">
            <div>
              <h2 className="ed-close-title">Stop fighting a spreadsheet from January.</h2>
              <p className="ed-close-sub">
                Start a {TRIAL_PERIOD_DAYS}-day free trial. A card is required. Cancel anytime.
              </p>
            </div>
            <div className="ed-close-actions">
              <a href="/signup" className="lp-btn-cream is-lg">
                {TRIAL_CTA}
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
            <a href="/signup">{TRIAL_CTA}</a>
            <a href="/privacy">Privacy</a>
            <a href="/terms">Terms</a>
          </nav>
          <p className="ed-footer-legal">Patent pending.</p>
        </div>
      </footer>

      <StickyMobileCta />
    </div>
  );
}
