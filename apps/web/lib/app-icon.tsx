import { ImageResponse } from "next/og";

// The app's mark as a PNG at any size, for home screens and install prompts. The maskable
// version keeps the letters inside the middle 80% so a round or squircle crop never cuts them.
export function appIcon(size: number, opts: { maskable?: boolean } = {}): ImageResponse {
  const font = Math.round(size * (opts.maskable ? 0.34 : 0.46));
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#0E2922",
          borderRadius: opts.maskable ? 0 : Math.round(size * 0.18),
          color: "#F5F0E6",
          fontSize: font,
          fontWeight: 700,
          fontFamily: "sans-serif",
          letterSpacing: "-0.04em",
        }}
      >
        LB
      </div>
    ),
    { width: size, height: size, headers: { "Cache-Control": "public, max-age=86400" } },
  );
}
