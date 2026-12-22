import type { Metadata } from "next";
import { LanguageSwitcher } from "@/app/components/language-switcher";
import { TRIAL_CTA, TRIAL_PERIOD_DAYS } from "@/lib/offer";
import { WerksLinkText } from "@/app/components/landing/werks-link-text";

const TITLE = "About Living Budget: David W. Brucker, P.E., founder and inventor";
const DESCRIPTION =
  "Meet David W. Brucker, P.E., of Kansas City, founder and inventor of the patent pending Living Budget, a budget for households and businesses that updates itself with your OK.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "https://livingbudget.com/about" },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: "https://livingbudget.com/about",
    siteName: "Living Budget",
    type: "website",
  },
};

const jsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": "https://livingbudget.com/#organization",
      name: "Living Budget",
      url: "https://livingbudget.com",
      logo: "https://livingbudget.com/icon.svg",
      founder: { "@id": "https://livingbudget.com/about#david-brucker" },
    },
    {
      "@type": "WebSite",
      "@id": "https://livingbudget.com/#website",
      name: "Living Budget",
      url: "https://livingbudget.com",
      publisher: { "@id": "https://livingbudget.com/#organization" },
    },
    {
      "@type": "Person",
      "@id": "https://livingbudget.com/about#david-brucker",
      name: "David W. Brucker, P.E.",
      honorificSuffix: "P.E.",
      jobTitle: "Founder and inventor of the patent pending Living Budget",
      description:
        "David W. Brucker, P.E., of Kansas City, is the founder and inventor of the patent pending Living Budget and the author of The First Freedom: A Small Book on Entrepreneurship.",
      homeLocation: { "@type": "Place", name: "Kansas City" },
      worksFor: { "@id": "https://livingbudget.com/#organization" },
    },
    {
      "@type": "AboutPage",
      "@id": "https://livingbudget.com/about#webpage",
      url: "https://livingbudget.com/about",
      name: TITLE,
      description: DESCRIPTION,
      isPartOf: { "@id": "https://livingbudget.com/#website" },
      about: { "@id": "https://livingbudget.com/#organization" },
      mainEntity: { "@id": "https://livingbudget.com/about#david-brucker" },
    },
  ],
};

function CheckIcon() {
  return (
    <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" focusable="false">
      <path d="m4.5 10.5 3.5 3.5 7.5-8" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const TRACK_RECORD = [
  {
    title: "Running operating businesses since 2004",
    body: "More than 20 years of running real businesses, where every dollar mattered from day one.",
  },
  {
    title: "From $36,000.00 to around $5,000,000.00 a year",
    body: "Year one brought in $36,000.00. Today the businesses do around $5,000,000.00 a year across three companies, with about 40 staff.",
  },
  {
    title: "Recognized in Kansas City",
    body: "Listed on Kansas City fastest-growing companies lists from 2019 to 2025.",
  },
  {
    title: "Author",
    body: "David wrote The First Freedom: A Small Book on Entrepreneurship.",
  },
];

export default function AboutPage() {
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
            <a href="/about" className="lp-nav-link is-desktop is-current" aria-current="page">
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
            <p className="ed-section-index">About Living Budget</p>
            <h1 className="about-title">
              Built by a business owner who wanted a budget that keeps up with real life.
            </h1>
            <p className="about-lead">
              Living Budget was founded and invented by <strong>David W. Brucker, P.E.</strong>, of Kansas City.
              David is the founder and inventor of the patent pending Living Budget.
            </p>
            <p className="about-lead">
              Living Budget is a budget for households and businesses that updates itself with your math and your
              OK. Nothing changes until you say so.
            </p>
            <div className="about-actions">
              <a href="/signup" className="lp-btn-ink is-lg">
                {TRIAL_CTA}
              </a>
              <a href="/personal" className="lp-btn-outline is-lg">
                See Personal
              </a>
              <a href="/business" className="lp-btn-outline is-lg">
                See Business
              </a>
            </div>
          </div>
        </section>

        <section className="ed-section about-story" aria-labelledby="about-story-title">
          <div className="ed-wrap about-two-col">
            <div>
              <p className="ed-section-index">Why Living Budget exists</p>
              <h2 className="ed-section-title" id="about-story-title">
                Real budgets do not stay frozen in January.
              </h2>
            </div>
            <div className="about-card about-prose">
              <p>
                From the very first year, every dollar mattered. That lesson never went away: knowing where the
                money is going, and where it is headed next, is what keeps a household or a business steady.
              </p>
              <p>
                Real households and businesses do not stay frozen on a January spreadsheet. Fuel, groceries, and
                overhead shift all year. Most budgets are written once and then drift out of date, and updating
                them by hand is easy to put off.
              </p>
              <p>
                So a budget should update itself, with your math and your OK. Living Budget compares your plan with
                what really happened, proposes the update with the exact math behind it, and waits for you to
                accept it, change it, or keep things as they are.
              </p>
            </div>
          </div>
        </section>

        <section className="ed-section about-track" aria-labelledby="about-track-title">
          <div className="ed-wrap">
            <div className="ed-section-head">
              <p className="ed-section-index">The founder</p>
              <h2 className="ed-section-title" id="about-track-title">
                David W. Brucker, P.E.
              </h2>
              <p className="about-sub">Founder and inventor of the patent pending Living Budget, Kansas City.</p>
            </div>
            <div className="about-grid">
              {TRACK_RECORD.map((item) => (
                <article className="about-card" key={item.title}>
                  <span className="ed-trust-icon" aria-hidden="true">
                    <CheckIcon />
                  </span>
                  <h3>{item.title}</h3>
                  <p>{item.body}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="ed-section about-both" aria-labelledby="about-both-title">
          <div className="ed-wrap">
            <div className="ed-section-head">
              <p className="ed-section-index">For households and businesses</p>
              <h2 className="ed-section-title" id="about-both-title">
                One idea, two kinds of budget.
              </h2>
            </div>
            <div className="about-grid is-two">
              <article className="about-card">
                <h3>Living Budget for Personal</h3>
                <p>
                  For households. Keep rent and other fixed bills locked, see when groceries, fuel, or utilities
                  drift, and review each proposed change before it is saved.
                </p>
                <p>
                  <a className="about-link" href="/personal">
                    See Living Budget for Personal
                  </a>
                </p>
              </article>
              <article className="about-card">
                <h3>Living Budget for Business</h3>
                <p>
                  For operating companies. Keep overhead and other fixed costs locked, and keep the operating
                  budget current as sales, fuel, materials, and costs change through the year.
                </p>
                <p>
                  <WerksLinkText text="Living Budget for Business is also included free inside Werks For You, which runs estimates, jobs, scheduling, invoicing, payments, payroll, and books for your business." />
                </p>
                <p>
                  <a className="about-link" href="/business">
                    See Living Budget for Business
                  </a>
                </p>
              </article>
            </div>
          </div>
        </section>

        <section className="ed-section about-support" aria-labelledby="about-support-title">
          <div className="ed-wrap">
            <div className="about-card about-support-card">
              <p className="ed-section-index">Support from a real person</p>
              <h2 className="ed-section-title" id="about-support-title">
                A real person replies within one business day.
              </h2>
              <p>
                For billing or account help, email{" "}
                <a className="ed-trust-mail" href="mailto:support@livingbudget.com">
                  support@livingbudget.com
                </a>
                . A real person replies within one business day.
              </p>
            </div>
          </div>
        </section>

        <section className="ed-close">
          <div className="ed-wrap ed-close-inner">
            <div>
              <h2 className="ed-close-title">Try a budget that keeps up with you.</h2>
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
            <a href="/">Home</a>
            <a href="/personal">Personal</a>
            <a href="/business">Business</a>
            <a href="/about" aria-current="page">
              About
            </a>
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
