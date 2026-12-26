import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { FREE_CTA, FREE_HREF, TRIAL_CTA } from "@/lib/offer";
import { ANSWERS, answerBySlug, answerUrl, categoryOf } from "@/lib/answers";
import { WerksLinkText } from "@/app/components/landing/werks-link-text";

export const dynamicParams = false;

export function generateStaticParams() {
  return ANSWERS.map((a) => ({ slug: a.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const a = answerBySlug(slug);
  if (!a) return {};
  const url = answerUrl(a.slug);
  return {
    title: a.question + " | Living Budget Answers",
    description: a.short,
    alternates: { canonical: url },
    openGraph: { title: a.question, description: a.short, url, siteName: "Living Budget", type: "article" },
    twitter: { card: "summary_large_image", title: a.question, description: a.short },
  };
}

const PUBLISHED = "2026-12-21";

export default async function AnswerPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const a = answerBySlug(slug);
  if (!a) notFound();
  const cat = categoryOf(a.category);
  const url = answerUrl(a.slug);
  const business = a.category === "business";
  const trialHref = business ? "/signup?mode=business&plan=business" : a.category === "personal" ? FREE_HREF : "/signup";
  const related = a.related.map((r) => answerBySlug(r)).filter((r) => !!r);

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Article",
        "@id": url + "#article",
        headline: a.question,
        description: a.short,
        url,
        datePublished: PUBLISHED,
        dateModified: PUBLISHED,
        inLanguage: "en-US",
        articleSection: cat.name,
        author: { "@type": "Organization", name: "Living Budget", url: "https://livingbudget.com" },
        publisher: { "@type": "Organization", name: "Living Budget", url: "https://livingbudget.com", logo: { "@type": "ImageObject", url: "https://livingbudget.com/icon.svg" } },
        mainEntityOfPage: { "@type": "WebPage", "@id": url },
      },
      {
        "@type": "FAQPage",
        "@id": url + "#faq",
        mainEntity: [{ "@type": "Question", name: a.question, acceptedAnswer: { "@type": "Answer", text: a.short } }],
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Home", item: "https://livingbudget.com/" },
          { "@type": "ListItem", position: 2, name: "Answers", item: "https://livingbudget.com/answers" },
          { "@type": "ListItem", position: 3, name: a.question, item: url },
        ],
      },
    ],
  };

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
        <article className="ans-article">
          <section className="ed-section about-hero ans-hero">
            <div className="ed-wrap ans-wrap">
              <nav className="ans-crumbs" aria-label="Breadcrumb">
                <a href="/">Home</a> <span aria-hidden="true">/</span> <a href="/answers">Answers</a>{" "}
                <span aria-hidden="true">/</span> <a href={"/answers#topic-" + cat.id}>{cat.name}</a>
              </nav>
              <h1 className="about-title ans-title">{a.question}</h1>
              <div className="ans-short">
                <p className="ans-short-label">Short answer</p>
                <p className="ans-short-text">{a.short}</p>
              </div>
            </div>
          </section>

          <section className="ed-section ans-body">
            <div className="ed-wrap ans-wrap">
              {a.sections.map((s) => (
                <section className="ans-section" key={s.heading}>
                  <h2>{s.heading}</h2>
                  {s.paragraphs.map((p, i) => (
                    <p key={i}>{business ? <WerksLinkText text={p} /> : p}</p>
                  ))}
                </section>
              ))}

              <aside className="ans-cta" aria-labelledby="ans-cta-title">
                <h2 id="ans-cta-title">See it in your own budget</h2>
                <p>
                  Living Budget runs in any phone or computer browser, with nothing to download or install. It compares
                  your plan with what really happened, proposes the update with the math shown, and waits for your OK.
                </p>
                <div className="ans-cta-actions">
                  <a className="lp-btn-ink is-lg" href={trialHref}>
                    {business ? TRIAL_CTA : FREE_CTA}
                  </a>
                  <a className="lp-btn-outline is-lg" href="/tools/budget-checkup">
                    Try the free Budget Checkup
                  </a>
                </div>
                <ul className="ans-cta-links">
                  <li>
                    <a href="/mcp">Connect Claude, ChatGPT, or Grok Bot</a>
                  </li>
                  {a.category !== "business" ? (
                    <li>
                      <a href="/personal">See Living Budget for Personal</a>
                    </li>
                  ) : null}
                  {a.category !== "personal" ? (
                    <li>
                      <a href="/business">See Living Budget for Business</a>
                    </li>
                  ) : null}
                </ul>
              </aside>

              <section className="ans-related" aria-labelledby="ans-related-title">
                <h2 id="ans-related-title">Related questions</h2>
                <ul>
                  {related.map((r) => (
                    <li key={r.slug}>
                      <a href={"/answers/" + r.slug}>{r.question}</a>
                    </li>
                  ))}
                  <li>
                    <a href="/answers">See all 40 answers</a>
                  </li>
                </ul>
              </section>
            </div>
          </section>
        </article>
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
            <a href="/answers">Answers</a>
            <a href="/guides">Guides</a>
            <a href="/mcp">AI Connector (MCP)</a>
            <a href="/signin">Sign in</a>
            <a href="/signup">{FREE_CTA}</a>
            <a href="/help">Help</a>
            <a href="/privacy">Privacy</a>
            <a href="/terms">Terms</a>
          </nav>
          <p className="ed-footer-legal">Patent pending.</p>
        </div>
      </footer>
    </div>
  );
}
