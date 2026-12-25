import { ImageResponse } from "next/og";

export const alt = "Living Budget: Start from what you really spend, not a January guess.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: "#faf9f5",
          borderTop: "14px solid #0f5132",
          padding: "64px 72px",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", fontSize: 34, fontWeight: 700, color: "#0f5132" }}>Living Budget. Built for Life.</div>
        <div style={{ display: "flex", flexDirection: "column", fontSize: 76, fontWeight: 800, lineHeight: 1.12, letterSpacing: "-0.02em", color: "#0f172a" }}>
          <span>Start from what you</span>
          <span style={{ color: "#0f5132" }}>really spend,</span>
          <span>not a January guess.</span>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 30, color: "#475569" }}>
          <span>Free Budget Checkup. No account, no card.</span>
          <span>Patent pending</span>
        </div>
      </div>
    ),
    size,
  );
}
