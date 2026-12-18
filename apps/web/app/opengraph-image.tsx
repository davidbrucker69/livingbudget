import { ImageResponse } from "next/og";

export const alt =
  "Living Budget: Watch your money. Easily track your budget. Example ledger showing a Groceries proposal from $800.00 to $930.00.";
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
          background: "#F5F0E6",
          padding: "54px 60px",
          fontFamily: "sans-serif",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 44,
          borderTop: "10px solid #0E2922",
        }}
      >
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            width: "53%",
            gap: 20,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <div
              style={{
                width: 42,
                height: 42,
                borderRadius: 3,
                background: "#0E2922",
                color: "#F5F0E6",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 20,
                fontWeight: 700,
              }}
            >
              LB
            </div>
            <span style={{ fontSize: 24, fontWeight: 700, color: "#111210", letterSpacing: "-0.02em" }}>
              Living Budget
            </span>
          </div>

          <div
            style={{
              display: "flex",
              flexDirection: "column",
              fontSize: 56,
              lineHeight: 1.04,
              fontWeight: 700,
              color: "#111210",
              letterSpacing: "-0.03em",
            }}
          >
            <span>Watch your money.</span>
            <span>Easily track your budget.</span>
          </div>

          <div style={{ fontSize: 21, lineHeight: 1.45, color: "#3A3B36" }}>
            Static budgets break the first month real life shows up. Review every drift with the math, and approve every change yourself.
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 16,
              fontSize: 16,
              fontWeight: 700,
              color: "#D84B1E",
              letterSpacing: "0.06em",
              textTransform: "uppercase",
            }}
          >
            <span>livingbudget.com</span>
            <span style={{ color: "#66635B" }}>·</span>
            <span style={{ color: "#111210" }}>Patent pending</span>
          </div>
        </div>

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            width: "43%",
            background: "#FAF7F0",
            border: "2px solid #111210",
            boxShadow: "8px 8px 0 #111210",
            padding: 28,
            gap: 16,
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              borderBottom: "1px solid #111210",
              paddingBottom: 12,
            }}
          >
            <span style={{ fontSize: 15, fontWeight: 700, color: "#111210", letterSpacing: "0.08em", textTransform: "uppercase" }}>
              Monthly Checkup
            </span>
            <span style={{ fontSize: 13, fontWeight: 700, color: "#D84B1E", letterSpacing: "0.08em", textTransform: "uppercase" }}>
              1 Proposal
            </span>
          </div>

          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              borderBottom: "1px solid #D5CDC0",
              paddingBottom: 12,
              fontSize: 18,
              color: "#3A3B36",
            }}
          >
            <span>Rent (locked)</span>
            <span style={{ fontWeight: 700, color: "#111210" }}>$1,850.00</span>
          </div>

          <div
            style={{
              display: "flex",
              flexDirection: "column",
              background: "#F5F0E6",
              borderLeft: "4px solid #D84B1E",
              padding: "16px 18px",
              gap: 10,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ fontSize: 20, fontWeight: 700, color: "#111210" }}>Groceries</span>
              <span style={{ fontSize: 14, fontWeight: 700, color: "#D84B1E" }}>+$130.00 DRIFT</span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 12, fontSize: 24, fontWeight: 700 }}>
              <span style={{ color: "#66635B" }}>$800.00</span>
              <span style={{ color: "#111210" }}>-&gt;</span>
              <span style={{ color: "#1D6A4A" }}>$930.00</span>
            </div>
            <div style={{ fontSize: 15, color: "#3A3B36", lineHeight: 1.4 }}>
              Why: averaged $930.00/mo over the last 3 months.
            </div>
          </div>

          <div style={{ display: "flex", gap: 10 }}>
            <div
              style={{
                flex: 1,
                background: "#0E2922",
                color: "#F5F0E6",
                padding: "11px 14px",
                fontSize: 15,
                fontWeight: 700,
                display: "flex",
                justifyContent: "center",
              }}
            >
              Accept $930.00
            </div>
            <div
              style={{
                border: "1px solid #111210",
                color: "#111210",
                padding: "11px 16px",
                fontSize: 15,
                fontWeight: 600,
                display: "flex",
                justifyContent: "center",
              }}
            >
              Change
            </div>
            <div
              style={{
                border: "1px solid #111210",
                color: "#111210",
                padding: "11px 16px",
                fontSize: 15,
                fontWeight: 600,
                display: "flex",
                justifyContent: "center",
              }}
            >
              Decline
            </div>
          </div>
        </div>
      </div>
    ),
    { ...size }
  );
}
