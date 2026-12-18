import { ImageResponse } from "next/og";

export const alt =
  "Living Budget: Watch your money. Easily track your budget. Example data showing a Groceries proposal from $800.00 to $930.00.";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          background: "#F6F8F6",
          padding: "56px 64px",
          fontFamily: "sans-serif",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 48,
        }}
      >
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            width: "52%",
            gap: 20,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <div
              style={{
                width: 44,
                height: 44,
                borderRadius: 10,
                background: "#0F3D33",
                color: "#FFFFFF",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 22,
                fontWeight: 700,
              }}
            >
              LB
            </div>
            <span style={{ fontSize: 26, fontWeight: 700, color: "#14201C" }}>
              Living Budget
            </span>
          </div>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              fontSize: 54,
              lineHeight: 1.1,
              fontWeight: 700,
              color: "#14201C",
            }}
          >
            <span>Watch your money.</span>
            <span>Easily track your budget.</span>
          </div>
          <div style={{ fontSize: 22, lineHeight: 1.45, color: "#3A4742" }}>
            Compare your plan with what actually happened and approve every change yourself.
          </div>
          <div style={{ fontSize: 18, fontWeight: 600, color: "#1B5E4E" }}>
            livingbudget.com
          </div>
        </div>

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            width: "44%",
            background: "#FFFFFF",
            border: "2px solid #D5DED9",
            borderRadius: 20,
            padding: 28,
            gap: 16,
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
            }}
          >
            <span style={{ fontSize: 20, fontWeight: 700, color: "#14201C" }}>
              Budget checkup
            </span>
            <span
              style={{
                fontSize: 14,
                fontWeight: 600,
                color: "#55635D",
                textTransform: "uppercase",
              }}
            >
              Example data
            </span>
          </div>

          <div
            style={{
              display: "flex",
              flexDirection: "column",
              background: "#F6F8F6",
              border: "1px solid #D5DED9",
              borderRadius: 14,
              padding: 20,
              gap: 12,
            }}
          >
            <div style={{ fontSize: 22, fontWeight: 700, color: "#14201C" }}>
              Groceries
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 14, fontSize: 24, fontWeight: 700 }}>
              <span style={{ color: "#3A4742" }}>$800.00</span>
              <span style={{ color: "#55635D" }}>-&gt;</span>
              <span style={{ color: "#0F3D33" }}>$930.00</span>
            </div>
            <div style={{ fontSize: 16, color: "#3A4742", lineHeight: 1.4 }}>
              Why: averaged $930.00 a month over the last 3 months.
            </div>
          </div>

          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              background: "#EEF3F0",
              borderRadius: 12,
              padding: "14px 18px",
              fontSize: 17,
              fontWeight: 600,
              color: "#14201C",
            }}
          >
            <span>Rent (locked)</span>
            <span>$1,850.00</span>
          </div>
        </div>
      </div>
    ),
    { ...size }
  );
}
