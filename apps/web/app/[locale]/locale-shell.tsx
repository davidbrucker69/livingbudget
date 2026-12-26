import type { ReactNode } from "react";
import { LOCALE_COPY, type Locale, type LocalePage } from "@/lib/i18n";
import { LanguageSwitcher } from "@/app/components/language-switcher";
import { WerksLinkText } from "@/app/components/landing/werks-link-text";

export { WerksLinkText };

/** Header, main, and footer shared by the localized pages, in the page's language. */
export function LocaleShell({ locale, page, jsonLd, children }: { locale: Locale; page: LocalePage; jsonLd: unknown; children: ReactNode }) {
  const c = LOCALE_COPY[locale];
  const base = "/" + locale;
  const business = page === "business";
  const trialHref = business ? "/signup?mode=business&plan=business" : "/signup?plan=free";
  return (
    <div className="lp-root about-root loc-root" lang={locale} data-audience={page === "business" ? "business" : page === "personal" ? "personal" : undefined}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <header className="lp-header">
        <div className="lp-header-inner">
          <a href={base} className="lp-wordmark">
            <img src="/icon.svg" alt="" width={30} height={30} className="lp-wordmark-icon" />
            <span>Living Budget</span>
            <span className="lp-wordmark-tag">{c.pending}</span>
          </a>
          <nav className="lp-nav" aria-label={c.ui.nav.primary}>
            <a href={base + "/personal"} className="lp-nav-link is-desktop" aria-current={page === "personal" ? "page" : undefined}>
              {c.ui.nav.personal}
            </a>
            <a href={base + "/business"} className="lp-nav-link is-desktop" aria-current={page === "business" ? "page" : undefined}>
              {c.ui.nav.business}
            </a>
            <a href={base + "/answers"} className="lp-nav-link is-desktop" aria-current={page === "answers" ? "page" : undefined}>
              {c.ui.nav.answers}
            </a>
            <a href="/signin" className="lp-nav-link is-always">
              {c.ui.nav.signin}
            </a>
            <a href={trialHref} className="lp-btn-ink is-header">
              <span className="lp-cta-full">{business ? c.ui.nav.trial : c.ui.cta.free}</span>
              <span className="lp-cta-short">{business ? c.ui.nav.trialShort : c.ui.cta.freeShort}</span>
            </a>
          </nav>
        </div>
      </header>
      <div className="loc-topbar">
        <div className="ed-wrap">
          <LanguageSwitcher page={page} current={locale} label={c.ui.switchLabel} />
        </div>
      </div>
      <main id="main" tabIndex={-1}>{children}</main>
      <footer className="ed-footer">
        <div className="ed-wrap ed-footer-inner">
          <div className="ed-footer-brand">
            <strong>Living Budget.</strong>
            <span>{c.ui.tagline}</span>
          </div>
          <nav className="ed-footer-links" aria-label="Footer">
            <a href={base}>{c.ui.footer.home}</a>
            <a href={base + "/personal"}>{c.ui.footer.personal}</a>
            <a href={base + "/business"}>{c.ui.footer.business}</a>
            <a href={base + "/answers"} aria-current={page === "answers" ? "page" : undefined}>
              {c.ui.footer.answers}
            </a>
            <a href="/tools" hrefLang="en">
              {c.ui.footer.tools}
            </a>
            <a href="/mcp" hrefLang="en">
              {c.ui.footer.mcp}
            </a>
            <a href="/signin">{c.ui.footer.signin}</a>
            <a href={trialHref}>{business ? c.ui.nav.trial : c.ui.cta.free}</a>
            <a href="/privacy" hrefLang="en">
              {c.ui.footer.privacy}
            </a>
            <a href="/terms" hrefLang="en">
              {c.ui.footer.terms}
            </a>
          </nav>
          <LanguageSwitcher page={page} current={locale} label={c.ui.switchLabel} navLabel={`${c.ui.switchLabel} (${c.ui.footer?.home ?? "footer"})`} />
          <p className="loc-english-note">{c.ui.englishNote}</p>
          <p className="ed-footer-legal">{c.pending}.</p>
        </div>
      </footer>
    </div>
  );
}

export function LocaleCtas({ locale, page }: { locale: Locale; page: LocalePage }) {
  const c = LOCALE_COPY[locale];
  const base = "/" + locale;
  const business = page === "business";
  const trialHref = business ? "/signup?mode=business&plan=business" : "/signup?plan=free";
  return (
    <section className="ed-section loc-cta" aria-label={business ? c.ui.cta.trial : c.ui.cta.free}>
      <div className="ed-wrap">
        <div className="about-card loc-cta-card">
          <div className="loc-cta-actions">
            <a href={trialHref} className="lp-btn-ink is-lg">
              {business ? c.ui.cta.trial : c.ui.cta.free}
            </a>
            <a href="/tools/budget-checkup" hrefLang="en" className="lp-btn-outline is-lg">
              {c.ui.cta.checkup}
            </a>
          </div>
          <p className="loc-card-note">{business ? c.ui.cta.cardNote : c.ui.cta.freeNote}</p>
          <ul className="loc-cta-links">
            <li>
              <a href="/mcp" hrefLang="en">
                {c.ui.cta.mcp}
              </a>
            </li>
            {page !== "answers" ? (
              <li>
                <a href={base + "/answers"}>{c.ui.cta.answers}</a>
              </li>
            ) : null}
            {page !== "personal" ? (
              <li>
                <a href={base + "/personal"}>{c.ui.cta.personal}</a>
              </li>
            ) : null}
            {page !== "business" ? (
              <li>
                <a href={base + "/business"}>{c.ui.cta.business}</a>
              </li>
            ) : null}
          </ul>
        </div>
      </div>
    </section>
  );
}
