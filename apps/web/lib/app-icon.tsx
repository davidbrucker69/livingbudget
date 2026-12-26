import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";

// The Living Budget app icon: a deep teal rounded square with the cream L and the gold and coral
// houses. Kept in step with public/brand/app-icon.svg.
async function brand(file: string): Promise<string> {
  const svg = await readFile(path.join(process.cwd(), "public", "brand", file));
  return `data:image/svg+xml;base64,${svg.toString("base64")}`;
}

// The app's mark as a PNG at any size, for home screens and install prompts. The maskable
// version is a full square with the mark inside the middle 80% so a round or squircle crop never cuts it.
export async function appIcon(size: number, opts: { maskable?: boolean } = {}): Promise<ImageResponse> {
  const src = await brand(opts.maskable ? "app-icon-maskable.svg" : "app-icon.svg");
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#0a5f5b" }}>
        <img src={src} width={size} height={size} alt="" />
      </div>
    ),
    { width: size, height: size, headers: { "Cache-Control": "public, max-age=86400" } },
  );
}
