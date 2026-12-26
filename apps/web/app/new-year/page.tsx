import type { Metadata } from "next";
import { HeroCheckupPreview } from "@/app/components/landing/hero-checkup-preview";
import { LanguageSwitcher } from "@/app/components/language-switcher";
import { FREE_CTA, FREE_HREF, FREE_NOTE, TRIAL_PERIOD_DAYS, planPriceLabel, publicPlan } from "@/lib/offer";

const URL_ = "https://livingbudget.com/new-year";
const TITLE = "New Year Budget: Start From What You Really Spend";
const DESCRIPTION =
  "Starting your finances from scratch this New Year? Begin with what you really spend, not a January guess. Run the free Budget Checkup in your browser, no account or card needed.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: URL_ },
  openGraph: { title: TITLE, description: DESCRIPTION, url: URL_, siteName: "Living Budget", type: "website" },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
};

const PERSONAL = publicPlan("personal")!;
const CHECKUP_HREF = "/tools/budget-checkup";

// Steps describe the product as it works today: the guided setup builds the first plan, and the
// checkup needs at least 2 months of transactions before it suggests changes.
const STEPS = [
  {
    title: "Say what you want, and why",
    body: "Start the guided setup. Pick what is going on right now, set a goal, and write down why it matters to you. You can stop and pick it up later.",
  },
  {
    title: "See if it all fits",
    body: "Add your pay, bills, debts, and a best guess for the rest, with some money for you. The reality check shows what is left or what is short, and gives you ways to fix it.",
  },
  {
    title: "Let the checkup correct the guess",
    body: "Import files from your bank or enter transactions by hand. With at least two months of them, the checkup compares your plan with what you really spent and shows the math. Accept each change, type your own number, or decline.",
  },
];

const FAQS = [
  {
    q: "I have never kept a budget. Can I start here?",
    a: "Yes. The guided setup asks for your pay, your bills, and a best guess for everything else, one step at a time. Once you add two or three months of transactions, the monthly checkup shows where the guess was off and proposes a new number. Nothing changes until you accept it.",
  },
  {
    q: "What does it cost to try?",
    a: `The Budget Checkup is free, with no account and no card. Living Budget has a Free plan for your household, with no card needed. If you want more, Personal starts with a ${TRIAL_PERIOD_DAYS}-day free trial, which needs a card, and is then ${planPriceLabel(PERSONAL, "monthly")} or ${planPriceLabel(PERSONAL, "yearly")}. Cancel anytime.`,
  },
  {
    q: "Do I have to link my bank?",
    a: "No. You can import files from your bank or enter transactions by hand. Automatic bank and card sync is coming soon.",
  },
  {
    q: "What if I fall off track in February?",
    a: "One hard month does not mean you failed. The monthly checkup looks at what you really spent and proposes an update you can accept, change, or decline. Earlier months stay measured against the plan you had at the time.",
  },
];

const jsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebPage",
      "@id": URL_ + "#page",
      name: TITLE,
      description: DESCRIPTION,
      url: URL_,
      isPartOf: { "@type": "WebSite", name: "Living Budget", url: "https://livingbudget.com" },
    },
    {
      "@type": "FAQPage",
      "@id": URL_ + "#faq",
      mainEntity: FAQS.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
    },
  ],
};

export default function NewYearPage() {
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
            <a href={FREE_HREF} className="lp-btn-ink is-header">
              <span className="lp-cta-full">{FREE_CTA}</span>
              <span className="lp-cta-short">{FREE_CTA}</span>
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
                New Year, from scratch
              </p>
              <h1 className="ed-hero-title">
                Start from what you <span className="ed-accent">really spend,</span> not a January guess.
              </h1>
              <p className="ed-hero-sub">
                A budget should give you realistic goals, not a financial prison. Living Budget compares your plan with
                what really happened, shows the math, and waits for your OK.
              </p>
              <div className="ed-hero-actions">
                <a href={CHECKUP_HREF} className="lp-btn-ink is-lg">
                  Run the free Budget Checkup
                </a>
                <a href={FREE_HREF} className="ed-hero-link">
                  {FREE_CTA}
                </a>
              </div>
              <p className="ed-hero-meta">
                The Budget Checkup needs no account. Starting your own budget is free, with no card needed.
              </p>
            </div>
            <div className="ed-hero-visual">
              <HeroCheckupPreview />
            </div>
          </div>
          <img src="/street.svg" alt="" className="street" />
        </section>

        <section className="ed-section" aria-labelledby="ny-free-title">
          <div className="ed-wrap">
            <div className="about-card about-support-card">
              <h2 className="ed-section-title" id="ny-free-title">
                Do this first. It is free.
              </h2>
              <p>
                Grab last month&apos;s bank or card statement. Enter your income, your bills, and what you meant to
                spend next to what you did spend. The Budget Checkup shows the gap in each category and a proposed next
                budget, right in your browser.
              </p>
              <div className="about-actions">
                <a href={CHECKUP_HREF} className="lp-btn-ink is-lg">
                  Open the Budget Checkup
                </a>
              </div>
            </div>
          </div>
        </section>

        <section className="ed-section" aria-labelledby="ny-steps-title">
          <div className="ed-wrap">
            <div className="ed-section-head">
              <p className="ed-section-index">Then keep it going</p>
              <h2 className="ed-section-title" id="ny-steps-title">
                From no budget to a working one in three steps
              </h2>
            </div>
            <div className="ed-steps-grid">
              {STEPS.map((s, i) => (
                <article className="ed-step" key={s.title}>
                  <span className="ed-step-num">Step {i + 1}</span>
                  <h3>{s.title}</h3>
                  <p>{s.body}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="ed-section" aria-labelledby="ny-faq-title">
          <div className="ed-wrap">
            <div className="ed-section-head">
              <p className="ed-section-index">Questions</p>
              <h2 className="ed-section-title" id="ny-faq-title">
                Before you start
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
              <h2 className="ed-close-title">Realistic goals. Not a financial prison.</h2>
              <p className="ed-close-sub">Living Budget. Built for Life.</p>
              <p className="ed-close-sub">{FREE_NOTE}</p>
            </div>
            <div className="ed-close-actions">
              <a href={FREE_HREF} className="lp-btn-cream is-lg">
                {FREE_CTA}
              </a>
              <a href={CHECKUP_HREF} className="ed-close-signin">
                Try the free checkup first
              </a>
            </div>
          </div>
        </section>
      </main>

      <footer className="ed-footer">
        <div className="ed-wrap ed-footer-inner">
          <div className="ed-footer-brand">
            <strong>Living Budget</strong>
            <span>Built for Life.</span>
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
            <a href={FREE_HREF}>{FREE_CTA}</a>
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
