import type { Metadata } from "next";
import { LanguageSwitcher } from "@/app/components/language-switcher";
import { languageAlternates } from "@/lib/i18n";
import { FREE_CTA, START_NOTE } from "@/lib/offer";
import { ANSWERS, ANSWER_CATEGORIES, answerUrl } from "@/lib/answers";
import { AnswerBrowser } from "./answer-browser";

const URL_ = "https://livingbudget.com/answers";
const TITLE = "Budgeting Answers: 40 Plain-English Answers for Households and Businesses";
const DESCRIPTION =
  "Plain-English answers to 40 real budgeting questions: personal budgeting, business and multi-entity budgets, locked bills and budget drift, and connecting AI assistants to Living Budget.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: languageAlternates("en", "answers"),
  openGraph: { title: TITLE, description: DESCRIPTION, url: URL_, siteName: "Living Budget", type: "website" },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
};

const jsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "CollectionPage",
      "@id": URL_ + "#webpage",
      name: TITLE,
      description: DESCRIPTION,
      url: URL_,
      isPartOf: { "@type": "WebSite", name: "Living Budget", url: "https://livingbudget.com" },
      mainEntity: {
        "@type": "ItemList",
        numberOfItems: ANSWERS.length,
        itemListElement: ANSWERS.map((a, i) => ({ "@type": "ListItem", position: i + 1, name: a.question, url: answerUrl(a.slug) })),
      },
    },
    {
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Home", item: "https://livingbudget.com/" },
        { "@type": "ListItem", position: 2, name: "Answers", item: URL_ },
      ],
    },
  ],
};

export default function AnswersHubPage() {
  const items = ANSWERS.map((a) => ({ slug: a.slug, category: a.category, question: a.question, short: a.short }));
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
              <span className="lp-cta-full">{FREE_CTA}</span>
              <span className="lp-cta-short">{FREE_CTA}</span>
            </a>
          </nav>
        </div>
      </header>

      <main id="main" tabIndex={-1}>
        <section className="ed-section about-hero">
          <div className="ed-wrap about-hero-inner">
            <p className="ed-section-index">Answers</p>
            <h1 className="about-title">Plain-English answers to real budgeting questions.</h1>
            <p className="about-lead">
              Forty questions households and businesses ask about budgeting, with a short answer first and practical
              steps after it. Pick a topic, or browse all forty.
            </p>
            <nav className="ans-jumps" aria-label="Answer topics">
              {ANSWER_CATEGORIES.map((c) => (
                <a key={c.id} className="ans-jump" href={"#topic-" + c.id}>
                  {c.name}
                </a>
              ))}
            </nav>
          </div>
        </section>

        <section className="ed-section ans-hub" aria-label="All answers">
          <div className="ed-wrap">
            <AnswerBrowser items={items} categories={ANSWER_CATEGORIES.map((c) => ({ ...c }))} />
          </div>
        </section>

        <section className="ed-section" aria-labelledby="ans-next-title">
          <div className="ed-wrap">
            <div className="ed-section-head">
              <p className="ed-section-index">Try it</p>
              <h2 className="ed-section-title" id="ans-next-title">
                Put these answers to work.
              </h2>
            </div>
            <div className="about-grid" style={{ marginTop: 24 }}>
              <article className="about-card">
                <h3>Free Budget Checkup</h3>
                <p>See where your budget drifted this month. Free in your browser, with nothing to download or install.</p>
                <p>
                  <a className="lp-btn-ink is-lg" href="/tools/budget-checkup">
                    Open the Budget Checkup
                  </a>
                </p>
              </article>
              <article className="about-card">
                <h3>Ask your AI assistant</h3>
                <p>Connect Living Budget to Claude, ChatGPT, or Grok Bot and ask about your budget directly.</p>
                <p>
                  <a className="about-link" href="/mcp">
                    See the AI connector setup
                  </a>
                </p>
              </article>
              <article className="about-card">
                <h3>Start your own living budget</h3>
                <p>Living Budget compares your plan with what happened and proposes updates for your OK. {START_NOTE}</p>
                <p>
                  <a className="lp-btn-ink is-lg" href="/signup">
                    {FREE_CTA}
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
            <strong>Living Budget.</strong>
            <span>Built for Life.</span>
          </div>
          <nav className="ed-footer-links" aria-label="Footer">
            <a href="/">Home</a>
            <a href="/personal">Personal</a>
            <a href="/business">Business</a>
            <a href="/about">About</a>
            <a href="/tools">Free tools</a>
            <a href="/answers" aria-current="page">Answers</a>
            <a href="/guides">Guides</a>
            <a href="/mcp">AI Connector (MCP)</a>
            <a href="/signin">Sign in</a>
            <a href="/signup">{FREE_CTA}</a>
            <a href="/help">Help</a>
            <a href="/privacy">Privacy</a>
            <a href="/terms">Terms</a>
          </nav>
          <LanguageSwitcher page="answers" current="en" />
          <p className="ed-footer-legal">Patent pending.</p>
        </div>
      </footer>
    </div>
  );
}
