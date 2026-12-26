import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/app",
    name: "Living Budget",
    short_name: "Budget",
    description: "A budget that updates itself, with your OK.",
    start_url: "/app",
    scope: "/",
    display: "standalone",
    background_color: "#ffd3bd",
    theme_color: "#ffd3bd",
    categories: ["finance", "productivity"],
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
    ],
    shortcuts: [{ name: "My budgets", url: "/app" }],
  };
}
