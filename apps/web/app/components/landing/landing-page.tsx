import { HeroBusinessPreview } from "./hero-business-preview";
import { LanguageSwitcher } from "@/app/components/language-switcher";
import { HeroCheckupPreview } from "./hero-checkup-preview";
import { PricingSection } from "./pricing-section";
import { StickyMobileCta } from "./sticky-mobile-cta";
import { VersionTimelinePreview } from "./version-timeline-preview";
import { VideoSlots } from "./video-slots";
import { OriginalSeal } from "./original-seal";
import { MobileMenu } from "./mobile-menu";
import { AudienceSwitch } from "./audience-switch";
import { WerksCallout } from "./werks-callout";
import { WerksLinkText } from "./werks-link-text";
import { TrustStrip } from "./trust-strip";
import { FREE_CTA, FREE_HREF, FREE_NOTE, TRIAL_CARD_NOTE, TRIAL_CTA, TRIAL_PERIOD_DAYS, signupHref } from "@/lib/offer";
import { videosFor, type Audience } from "@/lib/videos";

const SHARED_FAQS = [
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
    a: "Right now, type them by hand or import CSV, Excel, OFX, QFX, or QIF files with up to 12 months of history. Automatic bank and card sync is coming soon.",
  },
  {
    q: "Can I import my bank's CSV or Excel download while automatic bank sync is coming soon?",
    a: "Yes. Download your transactions from your bank or card website as a CSV or Excel file (OFX, QFX, and QIF downloads work too), then import the file in Living Budget. Up to 12 months of history can come in at once, and importing the same file twice adds nothing twice.",
  },
  {
    q: "Is my data secure?",
    a: "Your password is stored only as a secure hash, never as plain text. Card details are handled by Stripe, our payment processor, and Living Budget keeps your plan and billing status, not your full card number. We do not sell your personal data.",
  },
  {
    q: "Can I export or delete my data?",
    a: "Yes. Email support@livingbudget.com to ask for a copy of your data or to delete your account and data. We delete it unless the law requires us to keep certain billing records.",
  },
  {
    q: "How do I cancel, and will I be charged?",
    a: "Sign in, open Plan and billing, and cancel. You can cancel anytime, including during the 30-day trial, and if you cancel before the trial ends you are not charged. If you cancel after a paid period has started, your paid features stay on until the end of the period you already paid for. Questions about a charge? Email support@livingbudget.com.",
  },
];

const HOUSEHOLD_FAQS = [
  {
    q: "Can I use Living Budget for free?",
    a: "Yes. A household can start on the Free plan with no card, and it does not run out. It includes the guided setup, your debt list and debt-free date, a forecast for this month and next, file imports, and a budget checkup whenever you run one. Personal adds a 12-month forecast, side by side debt payoff plans, scheduled checkups, alerts, and shared household members.",
  },
];

const BUSINESS_FAQS = [
  {
    q: "For businesses, does a budget update mess up estimates I already sent?",
    a: "No. Living Budget focuses on budgeting and cash-flow checkups, so updating your budget never changes an estimate you already sent. Full estimating, jobs, scheduling, invoicing, payments, payroll, and books live in Werks For You, where Living Budget for Business is included free.",
  },
  {
    q: "Which ledger formats does Business import?",
    a: "Business loads your books from a profit and loss by month exported from your accounting software as a CSV or Excel (.xlsx) file, with this year so far and last year. Bank and card transactions can also come in from CSV, Excel, OFX, QFX, or QIF downloads.",
  },
];

function faqsFor(audience: Audience) {
  return audience === "business" ? [...SHARED_FAQS, ...BUSINESS_FAQS] : [...HOUSEHOLD_FAQS, ...SHARED_FAQS];
}

function jsonLd(audience: Audience, path: string) {
  const faqs = faqsFor(audience);
  const offers =
    audience === "business"
      ? [
          { "@type": "Offer", name: "Business Single Entity Monthly", price: "29.00", priceCurrency: "USD" },
          { "@type": "Offer", name: "Business Single Entity Yearly", price: "278.00", priceCurrency: "USD" },
          { "@type": "Offer", name: "Business Multi-Entity Monthly", price: "59.00", priceCurrency: "USD" },
          { "@type": "Offer", name: "Business Multi-Entity Yearly", price: "566.00", priceCurrency: "USD" },
        ]
      : [
          { "@type": "Offer", name: "Free", price: "0.00", priceCurrency: "USD" },
          { "@type": "Offer", name: "Personal Monthly", price: "4.99", priceCurrency: "USD" },
          { "@type": "Offer", name: "Personal Yearly", price: "48.00", priceCurrency: "USD" },
        ];
  return {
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
        name: audience === "business" ? "Living Budget for Business" : "Living Budget for Personal",
        publisher: { "@id": "https://livingbudget.com/#organization" },
        applicationCategory: "FinanceApplication",
        operatingSystem: "Web",
        url: `https://livingbudget.com${path}`,
        description:
          audience === "business"
            ? "Living Budget keeps a company operating budget current, proposes updates with the math, and waits for your approval. Patent pending."
            : "Living Budget keeps a household budget current, proposes updates with the math, and waits for your approval. Patent pending.",
        offers,
      },
      {
        "@type": "FAQPage",
        mainEntity: faqs.map((item) => ({
          "@type": "Question",
          name: item.q,
          acceptedAnswer: { "@type": "Answer", text: item.a },
        })),
      },
      ...videosFor(audience).map((video) => video.schema),
    ],
  };
}

export function LandingPage({ audience, path }: { audience: Audience; path: string }) {
  const faqs = faqsFor(audience);
  const trialHref = audience === "business" ? signupHref("business", "monthly") : FREE_HREF;
  const cta = audience === "business" ? TRIAL_CTA : FREE_CTA;
  const startNote = audience === "business" ? TRIAL_CARD_NOTE : FREE_NOTE;
  const otherHref = audience === "business" ? "/personal" : "/business";
  const otherLabel = audience === "business" ? "See Personal" : "See Business";

  return (
    <div className="lp-root" data-audience={audience}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd(audience, path)) }} />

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
            <a href="#videos" className="lp-nav-link is-desktop">
              Videos
            </a>
            <a href="#pricing" className="lp-nav-link is-desktop">
              Pricing
            </a>
            <a href="#faq" className="lp-nav-link is-desktop">
              FAQ
            </a>
            <a href="/about" className="lp-nav-link is-desktop">
              About
            </a>
            <a href="/signin" className="lp-nav-link is-always">
              Sign in
            </a>
            <MobileMenu />
            <a href={trialHref} className="lp-btn-ink is-header">
              <span className="lp-cta-full">{cta}</span>
              <span className="lp-cta-short">{audience === "business" ? "Start trial" : FREE_CTA}</span>
            </a>
          </nav>
        </div>
      </header>

      <AudienceSwitch audience={audience} />

      <main id="main" tabIndex={-1}>
        <section className="ed-hero">
          <div className="ed-wrap ed-hero-grid">
            <div className="ed-hero-copy">
              <p className="ed-kicker">
                <span className="ed-kicker-sq" aria-hidden="true" />
                {audience === "business" ? "Business budgeting · Patent pending" : "Personal budgeting · Patent pending"}
              </p>

              <h1 className="ed-hero-title">
                Built for Life.
              </h1>
              <p className="ed-hero-promise">A budget that updates itself, with your OK.</p>

              <p className="ed-hero-sub">
                {audience === "business"
                  ? "Living Budget watches sales, fuel, materials, and overhead, proposes the update with the math, and waits for your call."
                  : "Realistic goals, not a financial prison. Living Budget watches what your household actually spends, proposes the update with the math, and waits for your call."}
              </p>
              <p className="ed-hero-webapp">
                Living Budget is a web app. Open livingbudget.com in any phone or computer browser.
                Nothing to download or install.
              </p>

              <div className="ed-hero-actions">
                <a href={trialHref} className="lp-btn-ink is-lg">
                  {cta}
                </a>
                <a href="#how-it-works" className="ed-hero-link">
                  See how it works
                </a>
              </div>

              <p className="ed-hero-meta">
                <span className="ed-hero-meta-full">{startNote}</span>
                <span className="ed-hero-meta-short">{audience === "business" ? "Card required. No charge today. Cancel anytime." : "No card needed."}</span>
              </p>
              {audience === "business" ? <WerksCallout /> : null}
            </div>

            <div className="ed-hero-visual">
              <OriginalSeal />
              {audience === "business" ? <HeroBusinessPreview /> : <HeroCheckupPreview />}
            </div>
          </div>
          <img src="/street.svg" alt="" className="street" />
        </section>

        <section className="ed-section ed-answer" id="what-is-living-budget">
          <div className="ed-wrap">
            <div className="ed-section-head">
              <p className="ed-section-index">What is Living Budget?</p>
              <h2 className="ed-section-title">
                {audience === "business" ? "A living budget for operating companies." : "A living budget for real household months."}
              </h2>
            </div>
            <p className="ed-answer-lead">
              {audience === "business"
                ? "Living Budget is a web app for operating companies. It runs in any phone or computer browser at livingbudget.com, with nothing to download or install. The optional WordPress and WooCommerce plugin is separate, for WordPress sites. It compares planned sales and overhead with your books, proposes an update with the math, and changes nothing until you accept. Shop overhead and other locked bills stay locked. Every accepted change is saved as a dated version."
                : "Living Budget is a web app for households. It runs in any phone or computer browser at livingbudget.com, with nothing to download or install. The optional WordPress and WooCommerce plugin is separate, for WordPress sites. It compares what you planned with what you actually spent, proposes an update with the math, and changes nothing until you accept. Fixed bills stay locked. Every accepted change is saved as a dated version."}{" "}
              {audience === "business" ? "" : "Start free, with no card needed. "}Paid plans start with a {TRIAL_PERIOD_DAYS}-day free trial.{" "}
              <a href={otherHref}>{otherLabel}</a>.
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
                  {audience === "business"
                    ? "Start with a 12-month ledger import or guided business setup. Automatic bank and card sync is coming soon."
                    : "Enter transactions by hand, or import CSV, Excel, OFX, QFX, or QIF files. Automatic bank and card sync is coming soon."}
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

            <VersionTimelinePreview lockedMode={audience} />

            <div className="ed-mid-cta">
              <div>
                <h3>Ready to try it on your own numbers?</h3>
                <p>{startNote}</p>
              </div>
              <a href={trialHref} className="lp-btn-ink is-lg">
                {cta}
              </a>
            </div>
          </div>
        </section>

        <VideoSlots audience={audience} />

        <section className="ed-section is-tinted" id="pricing">
          <div className="ed-wrap">
            <div className="ed-section-head">
              <p className="ed-section-index">Simple pricing</p>
              <h2 className="ed-section-title">
                {audience === "business" ? "Business numbers. No gotchas." : "Personal numbers. No gotchas."}
              </h2>
            </div>

            <PricingSection audience={audience} />
          </div>
        </section>

        <TrustStrip audience={audience} />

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
              {faqs.map((item) => (
                <details key={item.q} className="ed-faq-item">
                  <summary>{item.q}</summary>
                  <p>
                    <WerksLinkText text={item.a} />
                  </p>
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
                {startNote}
              </p>
            </div>
            <div className="ed-close-actions">
              <a href={trialHref} className="lp-btn-cream is-lg">
                {cta}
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
            <strong>Living Budget.</strong>
            <span>Built for Life.</span>
          </div>
          <nav className="ed-footer-links" aria-label="Footer">
            <a href="/personal">Personal</a>
            <a href="/business">Business</a>
            <a href="/about">About</a>
            <a href="/tools">Free tools</a>
            <a href="/answers">Answers</a>
            <a href="/guides">Guides</a>
            <a href="/mcp">AI Connector (MCP)</a>
            <a href="/wordpress">WordPress plugin</a>
            <a href="#how-it-works">How it works</a>
            <a href="#pricing">Pricing</a>
            <a href="#faq">FAQ</a>
            <a href="/signin">Sign in</a>
            <a href={trialHref}>{cta}</a>
            <a href="/help">Help</a>
            <a href="/privacy">Privacy</a>
            <a href="/terms">Terms</a>
          </nav>
          <LanguageSwitcher page={path === "/" ? "home" : audience === "business" ? "business" : "personal"} current="en" />
          <p className="ed-footer-legal">Patent pending.</p>
        </div>
      </footer>

      <StickyMobileCta href={trialHref} label={cta} />
    </div>
  );
}
