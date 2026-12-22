import type { Metadata } from "next";
import { LOCALE_COPY, localeUrl } from "@/lib/i18n";
import { LocaleCtas, LocaleShell } from "../locale-shell";
import { localeMetadata, localeOr404, localeParams } from "../locale-meta";

export const dynamicParams = false;
export const generateStaticParams = localeParams;

type Props = { params: Promise<{ locale: string }> };
const PAGE = "answers" as const;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return localeMetadata((await params).locale, PAGE);
}

export default async function LocaleAnswers({ params }: Props) {
  const locale = localeOr404((await params).locale);
  const c = LOCALE_COPY[locale];
  const a = c.answers;
  const url = localeUrl(locale, PAGE);
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "FAQPage",
        "@id": url + "#faq",
        name: a.title,
        description: a.description,
        url,
        inLanguage: locale,
        mainEntity: a.faqs.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: c.ui.footer.home, item: localeUrl(locale, "home") },
          { "@type": "ListItem", position: 2, name: c.ui.footer.answers, item: url },
        ],
      },
    ],
  };
  return (
    <LocaleShell locale={locale} page={PAGE} jsonLd={jsonLd}>
      <section className="ed-section about-hero">
        <div className="ed-wrap about-hero-inner">
          <p className="ed-section-index">{a.kicker}</p>
          <h1 className="about-title">{a.h1}</h1>
          <p className="about-lead">{a.lead}</p>
        </div>
      </section>

      <section className="ed-section loc-faq" aria-label={a.h1}>
        <div className="ed-wrap ans-wrap">
          {a.faqs.map((f, i) => (
            <article className="about-card loc-qa" key={f.q} id={"q" + (i + 1)}>
              <h2>{f.q}</h2>
              <p className="loc-short-label">{a.shortLabel}</p>
              <p className="loc-answer">{f.a}</p>
            </article>
          ))}
          <p className="loc-more">
            <a className="about-link" href="/answers" hrefLang="en">
              {a.moreEnglish}
            </a>
          </p>
        </div>
      </section>

      <LocaleCtas locale={locale} page={PAGE} />
    </LocaleShell>
  );
}
