import { ImageResponse } from "next/og";

// Three houses rising like a bar chart. Kept in step with public/icon.svg.
const HOUSES = `<path d="M8 53V37L16 30L24 37V53Z" fill="#f7b63f"/><path d="M24 53V26L32 19L40 26V53Z" fill="#c93426"/><path d="M40 53V17L48 10L56 17V53Z" fill="#0e6f6b"/><rect x="29" y="40" width="6" height="13" fill="#fff"/>`;

function houses(viewBox: string): string {
  return "data:image/svg+xml;utf8," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">${HOUSES}</svg>`);
}

// The app's mark as a PNG at any size, for home screens and install prompts. The maskable
// version keeps the houses inside the middle 80% so a round or squircle crop never cuts them.
export function appIcon(size: number, opts: { maskable?: boolean } = {}): ImageResponse {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          background: opts.maskable ? "#ffd3bd" : "#fff3e2",
          borderRadius: opts.maskable ? 0 : Math.round(size * 0.22),
        }}
      >
        <img src={houses(opts.maskable ? "-8 -8 80 80" : "0 0 64 64")} width={size} height={size} alt="" />
      </div>
    ),
    { width: size, height: size, headers: { "Cache-Control": "public, max-age=86400" } },
  );
}
