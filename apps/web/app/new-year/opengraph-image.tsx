import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";

export const alt =
  "Living Budget. Built for Life. Start from what you really spend, not a January guess. A sunrise street of homes and a grocery store.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function OpenGraphImage() {
  const [street, logo, nunito] = await Promise.all([
    readFile(path.join(process.cwd(), "public", "street.svg")),
    readFile(path.join(process.cwd(), "public", "brand", "logo-horizontal.svg")),
    // Nunito ExtraBold, cut down to the letters a share image needs (SIL Open Font License).
    readFile(path.join(process.cwd(), "assets", "nunito-800.ttf")),
  ]);
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: "#ffd3bd",
          color: "#4a1d52",
          fontFamily: "Nunito",
          fontWeight: 800,
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", padding: "40px 60px 0" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <img src={`data:image/svg+xml;base64,${logo.toString("base64")}`} width={218} height={56} alt="" />
            <div style={{ display: "flex", fontSize: 24 }}>Patent pending</div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", marginTop: 24, fontSize: 72, lineHeight: 1.04, letterSpacing: "-0.02em" }}>
            <span>Start from what you really</span>
            <span>spend, not a January guess.</span>
          </div>
        </div>
        <img src={`data:image/svg+xml;base64,${street.toString("base64")}`} width={1200} height={312} alt="" />
      </div>
    ),
    { ...size, fonts: [{ name: "Nunito", data: nunito, weight: 800, style: "normal" }] },
  );
}
