export interface BackTarget {
  href: string;
  label: string;
}

export function BackLinks({ targets }: { targets: BackTarget[] }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 12, marginTop: 20 }}>
      {targets.map((t) => (
        <a
          key={t.href}
          href={t.href}
          style={{
            display: "inline-flex",
            alignItems: "center",
            minHeight: 44,
            minWidth: 44,
            padding: "8px 16px",
            borderRadius: 8,
            border: "1px solid #c93426",
            background: "#c93426",
            color: "#fff",
            fontFamily: "var(--font-sans), system-ui, sans-serif",
            fontSize: 16,
            fontWeight: 700,
            textDecoration: "none",
          }}
        >
          {t.label}
        </a>
      ))}
    </div>
  );
}
