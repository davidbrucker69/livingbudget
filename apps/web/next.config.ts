import type { NextConfig } from "next";

const config: NextConfig = {
  // The workspace packages ship TypeScript source.
  transpilePackages: ["@livingbudget/connectors", "@livingbudget/core", "@livingbudget/db", "@livingbudget/engine", "@livingbudget/ingest", "@livingbudget/mcp", "@livingbudget/money"],
  serverExternalPackages: ["postgres", "exceljs", "@modelcontextprotocol/server"],
  poweredByHeader: false,
  // Addresses people guess, sent to the page that has the answer.
  async redirects() {
    const to = (destination: string, ...sources: string[]) => sources.map((source) => ({ source, destination, permanent: false }));
    return [
      ...to("/signin", "/login", "/log-in", "/sign-in"),
      ...to("/account", "/logout", "/log-out", "/sign-out"),
      ...to("/signup", "/register", "/sign-up"),
      ...to("/forgot", "/forgot-password"),
      ...to("/#pricing", "/pricing"),
      ...to("/#faq", "/faq"),
      ...to("/help", "/contact", "/support"),
    ];
  },
  // On every page: https only, no guessing file types, no full address sent to other sites,
  // no camera, microphone or location, and never inside another site's frame.
  async headers() {
    const everyPage = [
      { key: "Strict-Transport-Security", value: "max-age=31536000" },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
      { key: "X-Frame-Options", value: "DENY" },
      {
        key: "Content-Security-Policy",
        // Next.js still emits inline boot scripts, so script-src keeps 'unsafe-inline'.
        // Plaid Link loads from cdn.plaid.com and talks to *.plaid.com. Stripe Checkout
        // and the billing portal are redirects, so they are listed on form-action.
        // Fonts are self-hosted by next/font. No third-party analytics script is loaded.
        value: [
          "default-src 'self'",
          "script-src 'self' 'unsafe-inline' https://cdn.plaid.com",
          "style-src 'self' 'unsafe-inline'",
          "img-src 'self' data: blob: https://cdn.plaid.com https://*.plaid.com",
          "font-src 'self'",
          "connect-src 'self' https://cdn.plaid.com https://*.plaid.com",
          "frame-src https://cdn.plaid.com https://*.plaid.com",
          "worker-src 'self' blob: https://cdn.plaid.com",
          "media-src 'self'",
          "manifest-src 'self'",
          "object-src 'none'",
          "base-uri 'self'",
          "form-action 'self' https://checkout.stripe.com https://billing.stripe.com",
          "frame-ancestors 'none'",
        ].join("; "),
      },
    ];
    return [
      { source: "/:path*", headers: everyPage },
      // The return from a bank carries a one time state value; never cache or pass it on.
      {
        source: "/plaid/oauth-return",
        headers: [
          { key: "Cache-Control", value: "no-store, private" },
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
        ],
      },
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
