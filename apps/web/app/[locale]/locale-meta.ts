import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LOCALES, LOCALE_COPY, OG_LOCALE, isLocale, languageAlternates, type Locale, type LocalePage } from "@/lib/i18n";

export const dynamicParamsForLocales = false;

export const localeParams = () => LOCALES.map((locale) => ({ locale }));

export function localeOr404(raw: string): Locale {
  if (!isLocale(raw)) notFound();
  return raw;
}

export function localeMetadata(raw: string, page: LocalePage): Metadata {
  if (!isLocale(raw)) return {};
  const c = LOCALE_COPY[raw];
  const m = page === "home" ? c.home : page === "personal" ? c.personal : page === "business" ? c.business : c.answers;
  const alt = languageAlternates(raw, page);
  return {
    title: m.title,
    description: m.description,
    alternates: alt,
    openGraph: { title: m.title, description: m.description, url: alt.canonical, siteName: "Living Budget", type: "website", locale: OG_LOCALE[raw] },
    twitter: { card: "summary_large_image", title: m.title, description: m.description },
  };
}
