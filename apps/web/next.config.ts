import type { NextConfig } from "next";

const config: NextConfig = {
  // The workspace packages ship TypeScript source.
  transpilePackages: ["@livingbudget/connectors", "@livingbudget/core", "@livingbudget/db", "@livingbudget/engine", "@livingbudget/ingest", "@livingbudget/mcp", "@livingbudget/money"],
  serverExternalPackages: ["postgres", "exceljs", "@modelcontextprotocol/server"],
  poweredByHeader: false,
  // The assistant consent and decision pages may never sit inside another site's frame.
  async headers() {
    const noFrames = [
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
    ];
    return [
      { source: "/oauth/authorize", headers: noFrames },
      { source: "/app/:tenant/decide/:token", headers: noFrames },
      // The service worker is checked for updates on every visit.
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }, { key: "Content-Type", value: "application/javascript; charset=utf-8" }] },
    ];
  },
  // The packages import their siblings as "./x.js" (NodeNext style); point that at the .ts file.
  // Turbopack does not map these yet, so builds use webpack (next build --webpack).
  webpack(cfg) {
    cfg.resolve = cfg.resolve ?? {};
    cfg.resolve.extensionAlias = { ".js": [".ts", ".tsx", ".js"] };
    return cfg;
  },
};

export default config;
