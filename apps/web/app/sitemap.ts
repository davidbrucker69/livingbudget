import type { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: "https://livingbudget.com/",
      lastModified: new Date("2026-12-17"),
      changeFrequency: "weekly",
      priority: 1,
    },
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
  ];
}
