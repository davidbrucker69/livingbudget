import type { MetadataRoute } from "next";
import { ALL_VIDEOS, watchUrl } from "../lib/videos";
import { ANSWERS, answerUrl } from "../lib/answers";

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
  ];
}
