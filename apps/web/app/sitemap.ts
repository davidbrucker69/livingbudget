import type { MetadataRoute } from "next";
import { ALL_VIDEOS, watchUrl } from "../lib/videos";
import { GUIDES, GUIDES_CHECKED, guideUrl } from "../lib/guides";
import { ANSWERS, answerUrl } from "../lib/answers";
import { LOCALES, LOCALE_PAGES, localeUrl, languageAlternates } from "../lib/i18n";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: "https://livingbudget.com/",
      lastModified: new Date("2026-12-19"),
      changeFrequency: "weekly",
      priority: 1,
    },
    {
      url: "https://livingbudget.com/personal",
      lastModified: new Date("2026-12-19"),
      changeFrequency: "weekly",
      priority: 0.9,
    },
    {
      url: "https://livingbudget.com/business",
      lastModified: new Date("2026-12-19"),
      changeFrequency: "weekly",
      priority: 0.9,
    },
    {
      url: "https://livingbudget.com/mcp",
      lastModified: new Date("2026-12-21"),
      changeFrequency: "monthly",
      priority: 0.8,
    },
    {
      url: "https://livingbudget.com/wordpress",
      lastModified: new Date("2026-12-26"),
      changeFrequency: "monthly",
      priority: 0.8,
    },
    {
      url: "https://livingbudget.com/tools",
      lastModified: new Date("2026-12-21"),
      changeFrequency: "monthly",
      priority: 0.8,
    },
    {
      url: "https://livingbudget.com/tools/budget-checkup",
      lastModified: new Date("2026-12-21"),
      changeFrequency: "monthly",
      priority: 0.8,
    },
    {
      url: "https://livingbudget.com/new-year",
      lastModified: new Date("2026-12-25"),
      changeFrequency: "monthly",
      priority: 0.8,
    },
    {
      url: "https://livingbudget.com/news",
      lastModified: new Date("2026-12-26"),
      changeFrequency: "yearly",
      priority: 0.5,
    },
    {
      url: "https://livingbudget.com/answers",
      lastModified: new Date("2026-12-21"),
      changeFrequency: "weekly",
      priority: 0.8,
    },
    ...ANSWERS.map((a) => ({
      url: answerUrl(a.slug),
      lastModified: new Date("2026-12-21"),
      changeFrequency: "monthly" as const,
      priority: 0.7,
    })),
    ...["https://livingbudget.com/guides", ...GUIDES.map((g) => guideUrl(g.slug))].map((url) => ({
      url,
      lastModified: new Date(GUIDES_CHECKED),
      changeFrequency: "monthly" as const,
      priority: 0.6,
    })),
    {
      url: "https://livingbudget.com/about",
      lastModified: new Date("2026-12-19"),
      changeFrequency: "monthly",
      priority: 0.6,
    },
    ...ALL_VIDEOS.map((video) => ({
      url: watchUrl(video.slug),
      lastModified: new Date("2026-12-19"),
      changeFrequency: "monthly" as const,
      priority: 0.7,
    })),
    {
      url: "https://livingbudget.com/signup",
      lastModified: new Date("2026-12-17"),
      changeFrequency: "monthly",
      priority: 0.8,
    },
    {
      url: "https://livingbudget.com/signin",
      lastModified: new Date("2026-12-17"),
      changeFrequency: "monthly",
      priority: 0.5,
    },
    {
      url: "https://livingbudget.com/help",
      lastModified: new Date("2026-12-26"),
      changeFrequency: "monthly",
      priority: 0.6,
    },
    {
      url: "https://livingbudget.com/privacy",
      lastModified: new Date("2026-12-18"),
      changeFrequency: "yearly",
      priority: 0.3,
    },
    {
      url: "https://livingbudget.com/terms",
      lastModified: new Date("2026-12-18"),
      changeFrequency: "yearly",
      priority: 0.3,
    },
    ...LOCALES.flatMap((locale) =>
    LOCALE_PAGES.map((page) => ({
      url: localeUrl(locale, page),
      lastModified: new Date("2026-12-21"),
      changeFrequency: "weekly" as const,
      priority: page === "home" ? 0.8 : 0.7,
      alternates: { languages: languageAlternates(locale, page).languages },
    })),
  ),
];
}
