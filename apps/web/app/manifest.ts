import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Living Budget",
    short_name: "Budget",
    start_url: "/app",
    display: "standalone",
    background_color: "#F5F0E6",
    theme_color: "#0E2922",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
  };
}
