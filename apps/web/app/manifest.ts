import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Living Budget",
    short_name: "Budget",
    start_url: "/app",
    display: "standalone",
    background_color: "#f7f8fa",
    theme_color: "#1f6f5c",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
  };
}
