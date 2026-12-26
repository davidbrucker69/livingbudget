import { LANGUAGE_NAMES, LOCALES, localePath, type LocalePage } from "@/lib/i18n";

/**
 * Language links for one page: English, Español, Français, Deutsch, Português. Each link goes to the
 * same page in that language. Plain links, so it works without JavaScript.
 */
export function LanguageSwitcher({ page, current, label = "Language", navLabel }: { page: LocalePage; current: "en" | "es" | "fr" | "de" | "pt"; label?: string; navLabel?: string }) {
  const langs = ["en", ...LOCALES] as const;
  return (
    <nav className="lang-switch" aria-label={navLabel ?? label}>
      <span className="lang-switch-label">{label}</span>
      <ul>
        {langs.map((l) => (
          <li key={l}>
            {l === current ? (
              <span className="lang-switch-link is-current" aria-current="true" lang={l}>
                {LANGUAGE_NAMES[l]}
              </span>
            ) : (
              <a className="lang-switch-link" href={localePath(l, page)} hrefLang={l} lang={l}>
                {LANGUAGE_NAMES[l]}
              </a>
            )}
          </li>
        ))}
      </ul>
    </nav>
  );
}
