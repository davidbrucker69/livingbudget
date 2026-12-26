import type { Metadata } from "next";
import { LOCALE_COPY, localeUrl, type LocalePage } from "@/lib/i18n";
import { LocaleCtas, LocaleShell } from "./locale-shell";
import { localeMetadata, localeOr404, localeParams } from "./locale-meta";

export const dynamicParams = false;
export const generateStaticParams = localeParams;

type Props = { params: Promise<{ locale: string }> };
const PAGE: LocalePage = "home";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return localeMetadata((await params).locale, PAGE);
}

export default async function LocaleHome({ params }: Props) {
  const locale = localeOr404((await params).locale);
  const c = LOCALE_COPY[locale];
  const h = c.home;
  const url = localeUrl(locale, PAGE);
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebPage",
        "@id": url + "#webpage",
        name: h.title,
        description: h.description,
        url,
        inLanguage: locale,
        isPartOf: { "@type": "WebSite", name: "Living Budget", url: "https://livingbudget.com" },
        publisher: { "@type": "Organization", name: "Living Budget", url: "https://livingbudget.com" },
      },
      {
        "@type": "SoftwareApplication",
        name: "Living Budget",
        applicationCategory: "FinanceApplication",
        operatingSystem: "Any (web browser)",
        inLanguage: locale,
        offers: [
          { "@type": "Offer", name: c.pricing.personalName, price: "4.99", priceCurrency: "USD" },
          { "@type": "Offer", name: c.pricing.businessName, price: "29.00", priceCurrency: "USD" },
          { "@type": "Offer", name: c.pricing.multiName, price: "59.00", priceCurrency: "USD" },
        ],
      },
    ],
  };
  const p = c.pricing;
  const plans = [
    { name: p.personalName, monthly: "$4.99/mo", yearly: "$48.00/yr", bullets: p.personalBullets, href: "/signup?mode=personal&plan=personal" },
    { name: p.businessName, monthly: "$29.00/mo", yearly: "$278.00/yr", bullets: p.businessBullets, href: "/signup?mode=business&plan=business" },
    { name: p.multiName, monthly: "$59.00/mo", yearly: "$566.00/yr", bullets: p.multiBullets, href: "/signup?plan=business-multi" },
  ];
  return (
    <LocaleShell locale={locale} page={PAGE} jsonLd={jsonLd}>
      <section className="ed-section about-hero">
        <div className="ed-wrap about-hero-inner">
          <p className="ed-section-index">
            {h.kicker} · {c.pending}
          </p>
          <h1 className="about-title">{h.h1}</h1>
          <p className="about-lead">{h.lead}</p>
          <p className="about-lead loc-webapp">{h.webapp}</p>
          <div className="about-actions">
            <a href="/signup?plan=free" className="lp-btn-ink is-lg">
              {c.ui.cta.free}
            </a>
            <a href={"/" + locale + "/personal"} className="lp-btn-outline is-lg">
              {c.ui.cta.personal}
            </a>
            <a href={"/" + locale + "/business"} className="lp-btn-outline is-lg">
              {c.ui.cta.business}
            </a>
          </div>
        </div>
      </section>

      <section className="ed-section" id="how-it-works" aria-labelledby="loc-how-title">
        <div className="ed-wrap">
          <div className="ed-section-head">
            <p className="ed-section-index">{c.ui.how}</p>
            <h2 className="ed-section-title" id="loc-how-title">
              {h.howTitle}
            </h2>
          </div>
          <ol className="about-grid loc-steps">
            {h.steps.map((s, i) => (
              <li className="about-card" key={s.title}>
                <span className="loc-step-num" aria-hidden="true">
                  {i + 1}
                </span>
                <h3>{s.title}</h3>
                <p>{s.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="ed-section" aria-labelledby="loc-who-title">
        <div className="ed-wrap">
          <h2 className="ed-section-title" id="loc-who-title">
            {h.whoTitle}
          </h2>
          <div className="about-grid is-two" style={{ marginTop: 24 }}>
            <article className="about-card">
              <h3>{h.personalCard.title}</h3>
              <p>{h.personalCard.body}</p>
              <p>
                <a className="about-link" href={"/" + locale + "/personal"}>
                  {c.ui.cta.personal}
                </a>
              </p>
            </article>
            <article className="about-card">
              <h3>{h.businessCard.title}</h3>
              <p>{h.businessCard.body}</p>
              <p>
                <a className="about-link" href={"/" + locale + "/business"}>
                  {c.ui.cta.business}
                </a>
              </p>
            </article>
          </div>
        </div>
      </section>

      <section className="ed-section" id="pricing" aria-labelledby="loc-pricing-title">
        <div className="ed-wrap">
          <div className="ed-section-head">
            <p className="ed-section-index">{c.ui.pricing}</p>
            <h2 className="ed-section-title" id="loc-pricing-title">
              {h.pricingTitle}
            </h2>
            <p className="about-sub">{h.pricingLead}</p>
          </div>
          <div className="loc-plans">
            {plans.map((pl) => (
              <article className="about-card loc-plan" key={pl.name}>
                <h3>{pl.name}</h3>
                <p className="loc-price">
                  <strong>{pl.monthly}</strong> <span>{p.or}</span> <strong>{pl.yearly}</strong>
                </p>
                <ul>
                  {pl.bullets.map((b) => (
                    <li key={b}>{b}</li>
                  ))}
                </ul>
                <a href={pl.href} className="lp-btn-ink is-lg">
                  {c.ui.cta.trial}
                </a>
              </article>
            ))}
          </div>
        </div>
      </section>

      <LocaleCtas locale={locale} page={PAGE} />
    </LocaleShell>
  );
}
