import type { NextConfig } from "next";

const config: NextConfig = {
  // The workspace packages ship TypeScript source.
  transpilePackages: ["@livingbudget/connectors", "@livingbudget/core", "@livingbudget/db", "@livingbudget/engine", "@livingbudget/ingest", "@livingbudget/money"],
  serverExternalPackages: ["postgres", "exceljs"],
  poweredByHeader: false,
  // The packages import their siblings as "./x.js" (NodeNext style); point that at the .ts file.
  // Turbopack does not map these yet, so builds use webpack (next build --webpack).
  webpack(cfg) {
    cfg.resolve = cfg.resolve ?? {};
    cfg.resolve.extensionAlias = { ".js": [".ts", ".tsx", ".js"] };
    return cfg;
  },
};

export default config;
