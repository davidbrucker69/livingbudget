import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";

export const alt =
  "Living Budget. Built for Life. A budget that updates itself, with your OK. A sunrise street of homes and a grocery store.";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

export default async function OpenGraphImage() {
  const [street, icon] = await Promise.all(
    ["street.svg", "icon.svg"].map(async (file) => {
      const svg = await readFile(path.join(process.cwd(), "public", file));
      return `data:image/svg+xml;base64,${svg.toString("base64")}`;
    }),
  );
  // Nunito ExtraBold, cut down to the letters a share image needs (SIL Open Font License).
  const nunito = await readFile(path.join(process.cwd(), "assets", "nunito-800.ttf"));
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
          fontFamily: "Nunito", fontWeight: 800,
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", padding: "40px 60px 0" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 16, fontSize: 38, fontWeight: 800 }}>
              <img src={icon} width={60} height={60} alt="" />
              Living Budget
            </div>
            <div style={{ display: "flex", fontSize: 24, fontWeight: 800 }}>livingbudget.com · Patent pending</div>
          </div>
          <div style={{ display: "flex", marginTop: 20, fontSize: 92, lineHeight: 1, fontWeight: 800, letterSpacing: "-0.03em" }}>
            Built for Life.
          </div>
          <div style={{ display: "flex", marginTop: 16, fontSize: 34, fontWeight: 800 }}>
            A budget that updates itself, with your OK.
          </div>
        </div>
        <img src={street} width={1200} height={312} alt="" />
      </div>
    ),
    { ...size, fonts: [{ name: "Nunito", data: nunito, weight: 800, style: "normal" }] },
  );
}
