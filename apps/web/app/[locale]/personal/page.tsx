import type { Metadata } from "next";
import { LOCALE_COPY, localeUrl } from "@/lib/i18n";
import { LocaleCtas, LocaleShell, WerksLinkText } from "../locale-shell";
import { localeMetadata, localeOr404, localeParams } from "../locale-meta";

export const dynamicParams = false;
export const generateStaticParams = localeParams;

type Props = { params: Promise<{ locale: string }> };
const PAGE = "personal" as const;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return localeMetadata((await params).locale, PAGE);
}

export default async function LocalePageView({ params }: Props) {
  const locale = localeOr404((await params).locale);
  const c = LOCALE_COPY[locale];
  const m = c.personal;
  const url = localeUrl(locale, PAGE);
  const business: boolean = false;
  const trialHref = business ? "/signup?mode=business&plan=business" : "/signup?mode=personal&plan=personal";
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebPage",
        "@id": url + "#webpage",
        name: m.title,
        description: m.description,
        url,
        inLanguage: locale,
        isPartOf: { "@type": "WebSite", name: "Living Budget", url: "https://livingbudget.com" },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: c.ui.footer.home, item: localeUrl(locale, "home") },
          { "@type": "ListItem", position: 2, name: business ? c.ui.nav.business : c.ui.nav.personal, item: url },
        ],
      },
    ],
  };
  return (
    <LocaleShell locale={locale} page={PAGE} jsonLd={jsonLd}>
      <section className="ed-section about-hero">
        <div className="ed-wrap about-hero-inner">
          <p className="ed-section-index">
            {m.kicker} · {c.pending}
          </p>
          <h1 className="about-title">{m.h1}</h1>
          <p className="about-lead">{m.lead}</p>
          <p className="about-lead loc-webapp">{c.home.webapp}</p>
          <div className="about-actions">
            <a href={trialHref} className="lp-btn-ink is-lg">
              {c.ui.cta.trial}
            </a>
            <a href="/tools/budget-checkup" hrefLang="en" className="lp-btn-outline is-lg">
              {c.ui.cta.checkup}
            </a>
          </div>
          <p className="loc-card-note">{c.ui.cta.cardNote}</p>
        </div>
      </section>

      <section className="ed-section" aria-labelledby="loc-points-title">
        <div className="ed-wrap">
          <h2 className="ed-section-title" id="loc-points-title">
            {m.pointsTitle}
          </h2>
          <div className="about-grid" style={{ marginTop: 24 }}>
            {m.points.map((pt) => (
              <article className="about-card" key={pt.title}>
                <h3>{pt.title}</h3>
                <p>{pt.body}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {business ? (
        <section className="ed-section" aria-labelledby="loc-werks-title">
          <div className="ed-wrap">
            <div className="about-card loc-werks">
              <h2 className="ed-section-title" id="loc-werks-title">
                <WerksLinkText text={c.business.werksTitle} />
              </h2>
              <p>
                <WerksLinkText text={c.business.werks} />
              </p>
              <p>{c.business.werksNote}</p>
            </div>
          </div>
        </section>
      ) : null}

      <LocaleCtas locale={locale} page={PAGE} />
    </LocaleShell>
  );
}
